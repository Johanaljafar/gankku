import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import "dayjs/locale/id";

dayjs.extend(relativeTime);
dayjs.locale("id");

export function timeAgo(unix: number, fallback = ""): string {
  if (!unix) return fallback;
  return dayjs.unix(unix).fromNow();
}
