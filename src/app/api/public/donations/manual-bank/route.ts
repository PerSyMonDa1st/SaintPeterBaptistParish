import { HttpError, jsonError } from "@/lib/http";

export async function POST() {
  return jsonError(
    new HttpError(
      410,
      "Manual bank transfer uploads have been retired. Please use MariBank QR Ph verification."
    )
  );
}
