/**
 * Utility function to extract human-readable device type, browser name,
 * and operating system from a raw HTTP User-Agent string.
 */
export function parseUserAgent(uaString: string | null | undefined): {
  device: string;
  browser: string;
  os: string;
} {
  if (!uaString) {
    return { device: "Desktop Workstation", browser: "Web Browser", os: "Windows 11" };
  }

  let browser = "Google Chrome";
  if (uaString.includes("Firefox/")) {
    browser = "Mozilla Firefox";
  } else if (uaString.includes("Edg/")) {
    browser = "Microsoft Edge";
  } else if (uaString.includes("Chrome/")) {
    browser = "Google Chrome";
  } else if (uaString.includes("Safari/")) {
    browser = "Apple Safari";
  } else if (uaString.includes("OPR/") || uaString.includes("Opera/")) {
    browser = "Opera";
  }

  let device = "Windows Desktop";
  let os = "Windows PC";

  if (uaString.includes("Windows NT 10.0")) os = "Windows 10/11";
  else if (uaString.includes("Windows NT 6.3")) os = "Windows 8.1";
  else if (uaString.includes("Windows NT 6.1")) os = "Windows 7";
  else if (uaString.includes("Mac OS X") || uaString.includes("Macintosh")) os = "macOS";
  else if (uaString.includes("Android")) os = "Android OS";
  else if (uaString.includes("iPhone OS") || uaString.includes("CPU OS") || uaString.includes("iPhone")) os = "iOS";
  else if (uaString.includes("Linux")) os = "Linux";

  if (uaString.includes("iPhone")) device = "iPhone Mobile";
  else if (uaString.includes("iPad")) device = "iPad Tablet";
  else if (uaString.includes("Android")) device = "Android Mobile";
  else if (uaString.includes("Macintosh")) device = "Mac Workstation";
  else if (uaString.includes("Linux")) device = "Linux PC";
  else if (uaString.includes("Windows")) device = "Windows Desktop";

  return { device, browser, os };
}
