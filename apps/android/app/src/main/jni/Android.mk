# termux.c is unchanged from termux-app v0.118.0 (terminal-emulator, Apache-2.0).
# Built here because Termux's own copy fails on phones with 16 KB memory pages.
LOCAL_PATH := $(call my-dir)
include $(CLEAR_VARS)
LOCAL_MODULE := libtermux
LOCAL_SRC_FILES := termux.c
include $(BUILD_SHARED_LIBRARY)
