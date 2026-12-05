#include <CoreFoundation/CoreFoundation.h>
#include <NetFS/NetFS.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void print_json_string(const char *value) {
  putchar('"');
  for (const unsigned char *p = (const unsigned char *)value; *p; p++) {
    if (*p == '"' || *p == '\\') putchar('\\');
    if (*p >= 0x20) putchar(*p);
  }
  putchar('"');
}

int main(int argc, char **argv) {
  if (argc != 2 && argc != 3) {
    fprintf(stderr, "Usage: netfs-mount <smb-url> [username]\n");
    return 64;
  }

  CFStringRef urlString = CFStringCreateWithCString(kCFAllocatorDefault, argv[1], kCFStringEncodingUTF8);
  CFURLRef url = CFURLCreateWithString(kCFAllocatorDefault, urlString, NULL);
  CFRelease(urlString);
  if (url == NULL) {
    fprintf(stderr, "Invalid SMB URL\n");
    return 64;
  }

  CFStringRef username = NULL;
  if (argc == 3 && argv[2][0] != '\0') {
    username = CFStringCreateWithCString(kCFAllocatorDefault, argv[2], kCFStringEncodingUTF8);
  }

  CFMutableDictionaryRef openOptions = CFDictionaryCreateMutable(
      kCFAllocatorDefault, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CFDictionarySetValue(openOptions, kNAUIOptionKey, kNAUIOptionAllowUI);

  CFArrayRef mountPoints = NULL;
  int status = NetFSMountURLSync(url, NULL, username, NULL, openOptions, NULL, &mountPoints);

  printf("{\"status\":%d,\"mountPoints\":[", status);
  if (mountPoints != NULL) {
    CFIndex count = CFArrayGetCount(mountPoints);
    for (CFIndex i = 0; i < count; i++) {
      if (i) putchar(',');
      CFStringRef path = (CFStringRef)CFArrayGetValueAtIndex(mountPoints, i);
      char buffer[4096];
      if (CFStringGetCString(path, buffer, sizeof(buffer), kCFStringEncodingUTF8)) {
        print_json_string(buffer);
      } else {
        print_json_string("");
      }
    }
  }
  printf("],\"message\":");
  if (status == 0) {
    puts("null}");
  } else {
    char message[80];
    snprintf(message, sizeof(message), "macOS NetFS mount failed (status %d)", status);
    print_json_string(message);
    puts("}");
  }

  if (mountPoints != NULL) CFRelease(mountPoints);
  CFRelease(openOptions);
  if (username != NULL) CFRelease(username);
  CFRelease(url);
  return status == 0 ? 0 : 1;
}
