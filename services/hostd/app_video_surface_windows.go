package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"unsafe"

	"golang.org/x/sys/windows"
)

type videoSurfaceBounds struct {
	X      int
	Y      int
	Width  int
	Height int
}

type videoSurfaceMessage struct {
	window  uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	point   [2]int32
	private uint32
}

func init() { runAppVideoSurface = serveAppVideoSurface }

func serveAppVideoSurface(args []string) error {
	if len(args) != 2 {
		return errors.New("expected owner window and process ID")
	}
	parent, parentErr := strconv.ParseUint(args[0], 10, 32)
	owner, ownerErr := strconv.ParseUint(args[1], 10, 32)
	if parentErr != nil || ownerErr != nil || parent == 0 || owner == 0 {
		return errors.New("invalid owner window or process ID")
	}

	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	user32 := windows.NewLazySystemDLL("user32.dll")
	var parentPID uint32
	user32.NewProc("GetWindowThreadProcessId").Call(uintptr(parent), uintptr(unsafe.Pointer(&parentPID)))
	if parentPID != uint32(owner) {
		return errors.New("owner window belongs to another process")
	}

	// Match Chromium's per-monitor DPI awareness before creating a child HWND.
	dpiAwareness := user32.NewProc("SetThreadDpiAwarenessContext")
	if dpiAwareness.Find() == nil {
		dpiAwareness.Call(^uintptr(3))
	}
	class := windows.StringToUTF16Ptr("Static")
	const childStyle = 0x40000000 | 0x04000000 | 0x02000000 | 0x00000004 // WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | SS_BLACKRECT
	window, _, err := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), 0,
		childStyle, 0, 0, 0, 0, uintptr(parent), 0, 0, 0)
	if window == 0 {
		return fmt.Errorf("create video surface: %w", err)
	}
	defer user32.NewProc("DestroyWindow").Call(window)
	setWindowPos := user32.NewProc("SetWindowPos")
	position := func(bounds videoSurfaceBounds, flags uintptr) error {
		flags |= 0x0010 // SWP_NOACTIVATE
		if bounds.Width > 0 && bounds.Height > 0 {
			flags |= 0x0040 // SWP_SHOWWINDOW
		} else {
			flags |= 0x0080 // SWP_HIDEWINDOW
		}
		result, _, err := setWindowPos.Call(window, 0, uintptr(bounds.X), uintptr(bounds.Y),
			uintptr(max(1, bounds.Width)), uintptr(max(1, bounds.Height)), flags)
		if result == 0 {
			return err
		}
		return nil
	}
	decoder := json.NewDecoder(os.Stdin)
	var initial videoSurfaceBounds
	if err := decoder.Decode(&initial); err != nil {
		return err
	}
	if err := position(initial, 0); err != nil {
		return fmt.Errorf("position video surface: %w", err)
	}
	if _, err := fmt.Fprintln(os.Stdout, uint32(window)); err != nil {
		return err
	}

	thread, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetCurrentThreadId").Call()
	go func() {
		postThreadMessage := user32.NewProc("PostThreadMessageW")
		defer postThreadMessage.Call(thread, 0x0012, 0, 0) // WM_QUIT
		for {
			var bounds videoSurfaceBounds
			if decoder.Decode(&bounds) != nil {
				return
			}
			if position(bounds, 0x4000) != nil { // SWP_ASYNCWINDOWPOS
				return
			}
		}
	}()

	getMessage := user32.NewProc("GetMessageW")
	dispatch := user32.NewProc("DispatchMessageW")
	for {
		var message videoSurfaceMessage
		result, _, err := getMessage.Call(uintptr(unsafe.Pointer(&message)), 0, 0, 0)
		switch int32(result) {
		case 0:
			return nil
		case -1:
			return fmt.Errorf("read video surface message: %w", err)
		}
		dispatch.Call(uintptr(unsafe.Pointer(&message)))
	}
}
