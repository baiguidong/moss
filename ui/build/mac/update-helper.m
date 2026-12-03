// Runs without elevated privileges. Keep the previous bundle until the updated
// application acknowledges its window. RENAME_SWAP leaves a launchable bundle at the original path.
#import <AppKit/AppKit.h>
#import <sys/file.h>
#import <sys/stat.h>
#import <signal.h>
#import <mach/machine.h>
#import <stdio.h>
#import <unistd.h>

static NSRunningApplication *launch(NSString *path, NSString *token) {
    NSURL *url = [NSURL fileURLWithPath:path isDirectory:YES];
    NSWorkspaceOpenConfiguration *config = [NSWorkspaceOpenConfiguration configuration];
    config.createsNewApplicationInstance = YES;
    NSMutableDictionary *env = [NSProcessInfo.processInfo.environment mutableCopy];
    [env removeObjectForKey:@"MOSS_UPDATE_HEALTH"];
    [env removeObjectForKey:@"MOSS_UPDATE_ROLLBACK"];
    if (token) env[@"MOSS_UPDATE_HEALTH"] = token;
    else env[@"MOSS_UPDATE_ROLLBACK"] = @"1";
    config.environment = env;
    __block BOOL done = NO;
    __block NSRunningApplication *running = nil;
    [NSWorkspace.sharedWorkspace openApplicationAtURL:url configuration:config
        completionHandler:^(NSRunningApplication *app, NSError *error) {
            running = app;
            if (error) NSLog(@"Moss update launch: %@", error);
            done = YES;
        }];
    while (!done) [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
    return running;
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc == 3 && strcmp(argv[1], "--verify-architecture") == 0) {
            NSBundle *bundle = [NSBundle bundleWithPath:[NSString stringWithUTF8String:argv[2]]];
#if defined(__arm64__)
            NSNumber *arch = @(CPU_TYPE_ARM64);
#else
            NSNumber *arch = @(CPU_TYPE_X86_64);
#endif
            return [bundle.executableArchitectures containsObject:arch] ? 0 : 1;
        }
        if (argc != 5 && argc != 6) return 2;
        pid_t parent = atoi(argv[1]);
        NSString *target = [NSString stringWithUTF8String:argv[2]];
        NSString *stage = [NSString stringWithUTF8String:argv[3]];
        NSString *replacement = [stage stringByAppendingPathComponent:@"Moss.app"];
        if (![target.pathExtension isEqual:@"app"] ||
            ![stage.lastPathComponent hasPrefix:@".moss-update-"] ||
            ![stage.stringByDeletingLastPathComponent isEqual:target.stringByDeletingLastPathComponent]) return 2;
        for (int i = 0; i < 100 && kill(parent, 0) == 0; ++i) usleep(100000);
        if (kill(parent, 0) == 0) {
            NSLog(@"Moss update cancelled because the app is still running");
            [NSFileManager.defaultManager removeItemAtPath:stage error:NULL];
            return 3;
        }
        const char *installed = target.fileSystemRepresentation;
        const char *next = replacement.fileSystemRepresentation;
        int fd = open(installed, O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
        struct stat before;
        if (fd < 0 || flock(fd, LOCK_EX) || lstat(installed, &before) ||
            before.st_ino != strtoull(argv[4], NULL, 10)) {
            NSLog(@"Moss update could not lock the original installation");
            [NSFileManager.defaultManager removeItemAtPath:stage error:NULL];
            return 4;
        }
        BOOL swapped = renamex_np(installed, next, RENAME_SWAP) == 0;
        if (!swapped) perror("Moss update swap");
        NSString *token = argc == 6 ? [NSUUID.UUID.UUIDString stringByReplacingOccurrencesOfString:@"-" withString:@""] : nil;
        NSRunningApplication *running = swapped ? launch(target, token) : nil;
        if (running && token) {
            NSString *ack = [[NSString stringWithUTF8String:argv[5]] stringByAppendingPathComponent:[@".ready-" stringByAppendingString:token]];
            NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:120];
            while (!running.terminated && ![NSFileManager.defaultManager fileExistsAtPath:ack] && deadline.timeIntervalSinceNow > 0)
                [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.08]];
            if ([NSFileManager.defaultManager fileExistsAtPath:ack])
                [NSFileManager.defaultManager removeItemAtPath:ack error:NULL];
            else if (!running.terminated) {
                [running terminate];
                for (int i = 0; i < 50 && !running.terminated; ++i)
                    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
                if (!running.terminated) [running forceTerminate];
                for (int i = 0; i < 50 && !running.terminated; ++i)
                    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
                if (!running.terminated) {
                    NSLog(@"New Moss is still running; preserved previous bundle at %@", replacement);
                    return 6;
                }
                running = nil;
            } else running = nil;
        }
        if (!running) {
            if (swapped && renamex_np(installed, next, RENAME_SWAP)) {
                perror("Moss update rollback");
                return 5; // Preserve both copies for recovery.
            }
            launch(target, nil);
        }
        NSError *error = nil;
        [NSFileManager.defaultManager removeItemAtPath:stage error:&error];
        if (error) NSLog(@"Moss update cleanup: %@", error);
    }
    return 0;
}
