#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <dlfcn.h>
#include <node_api.h>
#include <stdatomic.h>
#include "client.h"
#include "render_gl.h"

@interface MossVideoView : NSOpenGLView {
@public
    mpv_handle *player;
    mpv_render_context *renderer;
    atomic_bool renderPending;
}
- (int)start:(const char *)socket;
- (void)stop;
@end

static void *findOpenGLProc(void *framework, const char *name) {
    return dlsym(framework, name);
}

static void requestRender(void *context) {
    MossVideoView *view = (__bridge MossVideoView *)context;
    if (atomic_exchange(&view->renderPending, true)) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        atomic_store(&view->renderPending, false);
        if (view->renderer && (mpv_render_context_update(view->renderer) & MPV_RENDER_UPDATE_FRAME)) {
            [view drawRect:view.bounds];
        }
    });
}

@implementation MossVideoView
- (int)start:(const char *)socket {
    [self setWantsBestResolutionOpenGLSurface:YES];
    [self.openGLContext makeCurrentContext];
    if (!self.openGLContext) return MPV_ERROR_UNSUPPORTED;
    player = mpv_create();
    if (!player) return MPV_ERROR_NOMEM;
    const char *options[][2] = {
        {"config", "no"}, {"profile", "fast"}, {"hwdec", "videotoolbox"},
        {"video-sync", "audio"}, {"load-scripts", "no"}, {"ytdl", "no"},
        {"resume-playback", "no"}, {"terminal", "no"}, {"idle", "yes"},
        {"sub-auto", "fuzzy"}, {"audio-file-auto", "no"}, {"input-ipc-server", socket},
    };
    for (size_t i = 0; i < sizeof(options) / sizeof(options[0]); ++i) {
        int result = mpv_set_option_string(player, options[i][0], options[i][1]);
        if (result < 0) return result;
    }
    int result = mpv_initialize(player);
    if (result < 0) return result;
    static void *openGLFramework;
    if (!openGLFramework) {
        openGLFramework = dlopen("/System/Library/Frameworks/OpenGL.framework/OpenGL", RTLD_NOW);
    }
    if (!openGLFramework) return MPV_ERROR_UNSUPPORTED;
    mpv_opengl_init_params openGL = {findOpenGLProc, openGLFramework};
    mpv_render_param parameters[] = {
        {MPV_RENDER_PARAM_API_TYPE, (void *)MPV_RENDER_API_TYPE_OPENGL},
        {MPV_RENDER_PARAM_OPENGL_INIT_PARAMS, &openGL}, {0},
    };
    result = mpv_render_context_create(&renderer, player, parameters);
    if (result < 0) return result;
    mpv_render_context_set_update_callback(renderer, requestRender, (__bridge void *)self);
    return 0;
}

- (void)drawRect:(NSRect)dirty {
    (void)dirty;
    if (!renderer) return;
    [self.openGLContext makeCurrentContext];
    NSSize size = [self convertRectToBacking:self.bounds].size;
    mpv_opengl_fbo target = {0, MAX(1, (int)size.width), MAX(1, (int)size.height), 0};
    int flip = 1;
    mpv_render_param parameters[] = {
        {MPV_RENDER_PARAM_OPENGL_FBO, &target}, {MPV_RENDER_PARAM_FLIP_Y, &flip}, {0},
    };
    mpv_render_context_render(renderer, parameters);
    [self.openGLContext flushBuffer];
    mpv_render_context_report_swap(renderer);
}

- (void)reshape {
    [super reshape];
    [self setNeedsDisplay:YES];
}

- (void)stop {
    if (renderer) {
        [self.openGLContext makeCurrentContext];
        mpv_render_context_set_update_callback(renderer, NULL, NULL);
        mpv_render_context_free(renderer);
        renderer = NULL;
    }
    if (player) {
        mpv_terminate_destroy(player);
        player = NULL;
    }
}
@end

@interface MossVideoSurface : NSObject <NSWindowDelegate>
@property(nonatomic, strong) MossVideoView *view;
@property(nonatomic, strong) NSWindow *floating;
@property(nonatomic, weak) NSView *parent;
@property(nonatomic, strong) NSButton *playButton;
@property(nonatomic, strong) NSSlider *progress;
@property(nonatomic, strong) NSTextField *timeLabel;
@property(nonatomic, strong) NSTimer *controlsTimer;
- (void)refreshControls;
- (void)place:(BOOL)detached;
- (void)close;
@end

static NSString *playbackTime(double seconds) {
    NSInteger time = (NSInteger)MAX(0, seconds);
    if (time >= 3600) {
        return [NSString stringWithFormat:@"%ld:%02ld:%02ld", time / 3600, (time / 60) % 60, time % 60];
    }
    return [NSString stringWithFormat:@"%02ld:%02ld", time / 60, time % 60];
}

@implementation MossVideoSurface
- (void)togglePlayback:(id)sender {
    (void)sender;
    if (!self.view->player) return;
    const char *command[] = {"cycle", "pause", NULL};
    mpv_command_async(self.view->player, 0, command);
}

- (void)seek:(NSSlider *)sender {
    if (!self.view->player) return;
    double seconds = sender.doubleValue;
    mpv_set_property_async(self.view->player, 0, "time-pos", MPV_FORMAT_DOUBLE, &seconds);
}

- (void)refreshControls {
    mpv_handle *player = self.view->player;
    if (!player) return;
    int paused = 0;
    double position = 0, duration = 0;
    mpv_get_property(player, "pause", MPV_FORMAT_FLAG, &paused);
    mpv_get_property(player, "time-pos", MPV_FORMAT_DOUBLE, &position);
    mpv_get_property(player, "duration", MPV_FORMAT_DOUBLE, &duration);
    self.playButton.title = paused ? @"播放" : @"暂停";
    self.progress.enabled = duration > 0;
    self.progress.maxValue = MAX(1, duration);
    self.progress.doubleValue = position;
    self.timeLabel.stringValue = [NSString stringWithFormat:@"%@ / %@", playbackTime(position), playbackTime(duration)];
}

- (void)showFloatingControls {
    NSView *content = self.floating.contentView;
    self.playButton = [NSButton buttonWithTitle:@"暂停" target:self action:@selector(togglePlayback:)];
    self.playButton.bezelStyle = NSBezelStyleRounded;
    self.progress = [NSSlider sliderWithValue:0 minValue:0 maxValue:1 target:self action:@selector(seek:)];
    self.progress.continuous = NO;
    self.progress.accessibilityLabel = @"播放进度";
    self.timeLabel = [NSTextField labelWithString:@"00:00 / 00:00"];
    self.timeLabel.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
    NSStackView *controls = [NSStackView stackViewWithViews:@[self.playButton, self.progress, self.timeLabel]];
    controls.spacing = 8;
    controls.edgeInsets = NSEdgeInsetsMake(0, 10, 0, 10);
    controls.translatesAutoresizingMaskIntoConstraints = NO;
    self.view.translatesAutoresizingMaskIntoConstraints = NO;
    [content addSubview:self.view];
    [content addSubview:controls];
    [NSLayoutConstraint activateConstraints:@[
        [controls.bottomAnchor constraintEqualToAnchor:content.bottomAnchor],
        [controls.leadingAnchor constraintEqualToAnchor:content.leadingAnchor],
        [controls.trailingAnchor constraintEqualToAnchor:content.trailingAnchor],
        [controls.heightAnchor constraintEqualToConstant:40],
        [self.view.topAnchor constraintEqualToAnchor:content.topAnchor],
        [self.view.leadingAnchor constraintEqualToAnchor:content.leadingAnchor],
        [self.view.trailingAnchor constraintEqualToAnchor:content.trailingAnchor],
        [self.view.bottomAnchor constraintEqualToAnchor:controls.topAnchor],
    ]];
    [self.progress setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    [self.timeLabel setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    __weak MossVideoSurface *weakSelf = self;
    self.controlsTimer = [NSTimer timerWithTimeInterval:0.25 repeats:YES block:^(NSTimer *timer) {
        MossVideoSurface *surface = weakSelf;
        if (surface) [surface refreshControls];
        else [timer invalidate];
    }];
    [[NSRunLoop mainRunLoop] addTimer:self.controlsTimer forMode:NSDefaultRunLoopMode];
    [self refreshControls];
}

- (void)closeFloatingWindow {
    [self.controlsTimer invalidate];
    self.controlsTimer = nil;
    self.floating.delegate = nil;
    [self.floating close];
    self.floating = nil;
    self.playButton = nil;
    self.progress = nil;
    self.timeLabel = nil;
}

- (void)place:(BOOL)detached {
    if (detached) {
        if (self.floating) return;
        NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
            NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
        self.floating = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 960, 540)
            styleMask:style backing:NSBackingStoreBuffered defer:NO];
        self.floating.releasedWhenClosed = NO;
        self.floating.title = @"Moss · MPV";
        [self.view removeFromSuperview];
        [self showFloatingControls];
        self.view.hidden = NO;
        self.floating.delegate = self;
        self.floating.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
        [self.floating center];
        [self.floating makeKeyAndOrderFront:nil];
    } else if (self.floating || self.view.superview != self.parent) {
        [self.view removeFromSuperview];
        [self closeFloatingWindow];
        self.view.translatesAutoresizingMaskIntoConstraints = YES;
        self.view.hidden = YES;
        [self.parent addSubview:self.view positioned:NSWindowAbove relativeTo:nil];
    }
    [self.view.openGLContext update];
    [self.view setNeedsDisplay:YES];
}
- (void)close {
    [self.view stop];
    [self.view removeFromSuperview];
    [self closeFloatingWindow];
}
- (void)windowWillClose:(NSNotification *)notification {
    (void)notification;
    [self.controlsTimer invalidate];
    if (self.view->player) {
        const char *command[] = {"stop", NULL};
        mpv_command_async(self.view->player, 0, command);
    }
}
@end

static MossVideoSurface *surfaceArg(napi_env env, napi_value value) {
    void *pointer = NULL;
    if (napi_get_value_external(env, value, &pointer) != napi_ok || !pointer) {
        napi_throw_type_error(env, NULL, "Invalid native video surface");
        return nil;
    }
    return (__bridge MossVideoSurface *)pointer;
}

static void releaseSurface(napi_env env, void *data, void *hint) {
    (void)env;
    (void)hint;
    MossVideoSurface *surface = (__bridge_transfer MossVideoSurface *)data;
    [surface close];
}

static napi_value openSurface(napi_env env, napi_callback_info info) {
    size_t count = 3;
    napi_value args[3];
    void *data = NULL;
    size_t length = 0;
    char socket[104];
    bool detached = false;
    napi_get_cb_info(env, info, &count, args, NULL, NULL);
    if (count != 3 || napi_get_buffer_info(env, args[0], &data, &length) != napi_ok ||
        length != sizeof(void *) || napi_get_value_bool(env, args[1], &detached) != napi_ok ||
        napi_get_value_string_utf8(env, args[2], socket, sizeof(socket), &length) != napi_ok ||
        length == 0 || length >= sizeof(socket) - 1) {
        napi_throw_type_error(env, NULL, "Invalid native video surface arguments");
        return NULL;
    }

    NSView *parent = (__bridge NSView *)*(void **)data;
    NSOpenGLPixelFormatAttribute attributes[] = {
        NSOpenGLPFAOpenGLProfile, NSOpenGLProfileVersion3_2Core,
        NSOpenGLPFAAccelerated, NSOpenGLPFADoubleBuffer, 0,
    };
    MossVideoSurface *surface = [MossVideoSurface new];
    surface.parent = parent;
    NSOpenGLPixelFormat *format = [[NSOpenGLPixelFormat alloc] initWithAttributes:attributes];
    surface.view = [[MossVideoView alloc] initWithFrame:NSMakeRect(0, 0, 960, 540) pixelFormat:format];
    if (!surface.view || !format) {
        napi_throw_error(env, NULL, "Cannot initialize the native OpenGL view");
        return NULL;
    }
    [surface place:detached];
    int error = [surface.view start:socket];
    if (error < 0) {
        [surface close];
        napi_throw_error(env, NULL, mpv_error_string(error));
        return NULL;
    }
    napi_value result;
    napi_create_external(env, (__bridge_retained void *)surface, releaseSurface, NULL, &result);
    return result;
}

static napi_value placeSurface(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    bool detached = false;
    napi_get_cb_info(env, info, &count, args, NULL, NULL);
    if (count != 2 || napi_get_value_bool(env, args[1], &detached) != napi_ok) return NULL;
    [surfaceArg(env, args[0]) place:detached];
    return NULL;
}

static napi_value resizeSurface(napi_env env, napi_callback_info info) {
    size_t count = 5;
    napi_value args[5];
    double bounds[4];
    napi_get_cb_info(env, info, &count, args, NULL, NULL);
    if (count != 5) return NULL;
    MossVideoSurface *surface = surfaceArg(env, args[0]);
    for (int i = 0; i < 4; i++) {
        if (napi_get_value_double(env, args[i + 1], &bounds[i]) != napi_ok) return NULL;
    }
    NSView *view = surface.view;
    if (view.superview && !surface.floating) {
        double y = view.superview.isFlipped ? bounds[1] : NSHeight(view.superview.bounds) - bounds[1] - bounds[3];
        view.hidden = bounds[2] <= 0 || bounds[3] <= 0;
        [view setFrame:NSMakeRect(bounds[0], y, MAX(bounds[2], 1), MAX(bounds[3], 1))];
    }
    return NULL;
}

static napi_value windowAction(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value arg;
    void *action = NULL;
    napi_get_cb_info(env, info, &count, &arg, NULL, &action);
    if (count != 1) return NULL;
    MossVideoSurface *surface = surfaceArg(env, arg);
    if (action == (void *)1) {
        [surface.floating toggleFullScreen:nil];
    } else if (action) {
        if (surface.view->player) {
            const char *command[] = {"stop", NULL};
            mpv_command(surface.view->player, command);
        }
    } else {
        [surface close];
    }
    return NULL;
}

static napi_value initialize(napi_env env, napi_value exports) {
    napi_property_descriptor properties[] = {
        {.utf8name = "open", .method = openSurface},
        {.utf8name = "resize", .method = resizeSurface},
        {.utf8name = "place", .method = placeSurface},
        {.utf8name = "close", .method = windowAction},
        {.utf8name = "fullscreen", .method = windowAction, .data = (void *)1},
        {.utf8name = "stopPlayback", .method = windowAction, .data = (void *)2},
    };
    napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties);
    return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, initialize)
