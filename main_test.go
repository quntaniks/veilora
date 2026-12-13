package main

import (
	"errors"
	"io/fs"
	"strings"
	"testing"
)

func TestDesktopElevation(t *testing.T) {
	for _, tc := range []struct {
		name                              string
		elevated, attempted, cancel, open bool
		prompts                           int
	}{
		{"ordinary launch", false, false, false, false, 1},
		{"declined", false, false, true, false, 1},
		{"failed elevation", false, true, false, false, 0},
		{"elevated child", true, true, false, true, 0},
		{"already admin", true, false, false, true, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			open := allowDesktopStart(tc.elevated, tc.attempted, func(args ...string) error {
				calls++
				if len(args) != 1 || args[0] != "--elevation-requested" {
					t.Fatalf("unexpected flags %v", args)
				}
				if tc.cancel {
					return errors.New("canceled")
				}
				return nil
			})
			if open != tc.open || calls != tc.prompts {
				t.Fatalf("open=%v prompts=%d", open, calls)
			}
		})
	}
}

func TestStandaloneFrontendIsEmbedded(t *testing.T) {
	index, err := assets.ReadFile("frontend/dist/index.html")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(index), "localhost:5173") || strings.Contains(string(index), "/@vite/client") {
		t.Fatal("embedded frontend references a development server")
	}
	files, err := fs.Glob(assets, "frontend/dist/assets/*.js")
	if err != nil || len(files) == 0 {
		t.Fatalf("production JavaScript missing from executable assets: files=%v, err=%v", files, err)
	}
}
