//go:build !windows

package vpn

import (
	"errors"
	"io"
)

func startTunnelGuard(Engine, string) (io.Closer, error) {
	return nil, errors.New("Windows OpenVPN is required")
}
