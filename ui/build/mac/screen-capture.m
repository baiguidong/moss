#import <Foundation/Foundation.h>
#import <AppKit/AppKit.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <CoreGraphics/CoreGraphics.h>
#include <node_api.h>

// ScreenCaptureKit may pad rows, and HDR displays may return a wide-gamut
// surface. The editor expects a tightly packed sRGB bitmap in BGRA order.
static NSData *bitmap(CGImageRef image, size_t width, size_t height) {
  if (!image || CGImageGetWidth(image) != width || CGImageGetHeight(image) != height) return nil;
  NSMutableData *pixels = [NSMutableData dataWithLength:width * height * 4];
  CGColorSpaceRef color = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef context = CGBitmapContextCreate(pixels.mutableBytes, width, height, 8, width * 4, color,
    kCGBitmapByteOrder32Little | kCGImageAlphaPremultipliedFirst);
  CGColorSpaceRelease(color);
  if (!context) return nil;
  CGContextDrawImage(context, CGRectMake(0, 0, width, height), image);
  CGContextRelease(context);
  return pixels;
}

static void deliver(napi_env env, napi_value callback, void *context, void *raw) {
  NSData *pixels = CFBridgingRelease(raw);
  if (!env) return;
  napi_value bytes, global;
  napi_get_global(env, &global);
  if (!pixels || napi_create_buffer_copy(env, pixels.length, pixels.bytes, NULL, &bytes) != napi_ok) {
    napi_get_null(env, &bytes);
  }
  napi_call_function(env, global, callback, 1, &bytes, NULL);
}

static napi_value capture(napi_env env, napi_callback_info info) {
  napi_value args[5], name;
  size_t count = 5;
  napi_get_cb_info(env, info, &count, args, NULL, NULL);
  uint32_t displayID, windowID, width, height;
  if (count != 5 || napi_get_value_uint32(env, args[0], &displayID) ||
      napi_get_value_uint32(env, args[1], &windowID) ||
      napi_get_value_uint32(env, args[2], &width) || napi_get_value_uint32(env, args[3], &height) ||
      !width || !height || (uint64_t)width * height > 32000000) {
    napi_throw_range_error(env, NULL, "Invalid capture request");
    return NULL;
  }
  napi_threadsafe_function handle;
  napi_create_string_utf8(env, "Moss screen capture", NAPI_AUTO_LENGTH, &name);
  if (napi_create_threadsafe_function(env, args[4], NULL, name, 1, 1, NULL, NULL, NULL, deliver, &handle) != napi_ok) {
    napi_throw_error(env, NULL, "Invalid capture callback");
    return NULL;
  }
  napi_unref_threadsafe_function(env, handle);
  void (^finish)(NSData *) = ^(NSData *data) {
    void *raw = (__bridge_retained void *)data;
    napi_status status = napi_call_threadsafe_function(handle, raw, napi_tsfn_nonblocking);
    if (status != napi_ok && raw) CFRelease(raw);
    if (status != napi_closing) napi_release_threadsafe_function(handle, napi_tsfn_release);
  };

  [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:NO
    completionHandler:^(SCShareableContent *content, NSError *error) {
      SCWindow *overlay = nil;
      for (SCWindow *win in content.windows) {
        if (win.windowID == windowID && win.owningApplication.processID == NSProcessInfo.processInfo.processIdentifier) {
          overlay = win;
          break;
        }
      }
      // Never include the live selection, or guess another display on failure.
      if (!overlay) return finish(nil);
      for (SCDisplay *display in content.displays) {
        if (display.displayID != displayID) continue;
        SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:display excludingWindows:@[overlay]];
        SCStreamConfiguration *config = [[SCStreamConfiguration alloc] init];
        config.width = width;
        config.height = height;
        config.showsCursor = NO;
        config.colorSpaceName = kCGColorSpaceSRGB;
        [SCScreenshotManager captureImageWithFilter:filter configuration:config
          completionHandler:^(CGImageRef image, NSError *err) {
            finish(err ? nil : bitmap(image, width, height));
          }];
        return;
      }
      finish(nil);
    }];
  return NULL;
}

// AppKit's opening zoom also transforms mouse coordinates during the first drag.
static napi_value prepare(napi_env env, napi_callback_info info) {
  napi_value arg;
  size_t count = 1;
  uint32_t windowID;
  napi_get_cb_info(env, info, &count, &arg, NULL, NULL);
  if (count && napi_get_value_uint32(env, arg, &windowID) == napi_ok) {
    NSWindow *window = [NSApp windowWithWindowNumber:windowID];
    window.animationBehavior = NSWindowAnimationBehaviorNone;
  }
  return NULL;
}

NAPI_MODULE_INIT() {
  napi_value fn, setup;
  napi_create_function(env, "capture", NAPI_AUTO_LENGTH, capture, NULL, &fn);
  napi_create_function(env, "prepare", NAPI_AUTO_LENGTH, prepare, NULL, &setup);
  napi_set_named_property(env, fn, "prepare", setup);
  return fn;
}
