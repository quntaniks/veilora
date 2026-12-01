//go:build !windows

package vpn

import "time"

func icmpPing(_ string, _ time.Duration) (int, bool) {
	return 0, false
}
