//go:build !windows

package vpn

import (
	"errors"
	"io"
)

func startTunnelGuard(Engine, string) (io.Closer, error) {
	return nil, errors.New("tunnel guard requires OpenVPN on Windows")
}
