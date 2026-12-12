//go:build !windows

package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Println("The HDMI PC report collector runs on Windows only.")
	os.Exit(1)
}
