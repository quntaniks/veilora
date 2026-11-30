//go:build windows

package autostart

import (
	"testing"
)

func TestStartCommand(t *testing.T) {
	path := `C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe`
	expected := `"` + path + `" --start --hidden`
	if actual := startCommand(path); actual != expected {
		t.Fatalf("expected startCommand %q, got %q", expected, actual)
	}
}

func TestIsAutostartCommandMatch(t *testing.T) {
	execPath := `C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe`

	cases := []struct {
		name     string
		value    string
		expected bool
	}{
		{
			name:     "exact quoted with standard flags",
			value:    `"C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe" --start --hidden`,
			expected: true,
		},
		{
			name:     "case-insensitive quoted with standard flags",
			value:    `"c:\users\user\appdata\local\programs\veilora\veilora\veilora.exe" --start --hidden`,
			expected: true,
		},
		{
			name:     "legacy unquoted with standard flags",
			value:    `C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe --start --hidden`,
			expected: true,
		},
		{
			name:     "legacy unquoted case-insensitive",
			value:    `c:\users\user\appdata\local\programs\veilora\veilora\veilora.exe --start --hidden`,
			expected: true,
		},
		{
			name:     "quoted path with additional flag",
			value:    `"C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe" --start --hidden --minimized`,
			expected: true,
		},
		{
			name:     "unquoted path with additional flag",
			value:    `C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe --start --hidden --minimized`,
			expected: true,
		},
		{
			name:     "path with spaces without quotes",
			value:    `C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exe`,
			expected: true,
		},
		{
			name:     "different executable path",
			value:    `"C:\AnotherApp\Veilora.exe" --start --hidden`,
			expected: false,
		},
		{
			name:     "prefix collision attack",
			value:    `"C:\Users\user\AppData\Local\Programs\Veilora\Veilora\Veilora.exeBad.exe" --start`,
			expected: false,
		},
		{
			name:     "empty registry value",
			value:    "",
			expected: false,
		},
		{
			name:     "whitespace only",
			value:    "   ",
			expected: false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			actual := isAutostartCommandMatch(tc.value, execPath)
			if actual != tc.expected {
				t.Errorf("isAutostartCommandMatch(%q, %q) = %v; expected %v", tc.value, execPath, actual, tc.expected)
			}
		})
	}
}
