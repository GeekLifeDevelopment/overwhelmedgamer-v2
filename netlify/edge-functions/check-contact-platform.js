import { validateContact } from "../../src/lib/gamePlatform.js";

// Netlify Forms accepts posts on static paths. Only inspect form POSTs and
// leave the original body intact for the honeypot, spam checks and forwarding.
export const config = { path: "/*", method: "POST" };

export default async function checkContactPlatform(request) {
  const type = request.headers.get("content-type") || "";
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(type)) return;

  let data;
  try {
    data = await request.clone().formData();
  } catch {
    return new Response("Please go back and check your form.", { status: 400 });
  }
  if (!data.getAll("form-name").includes("contact")) return;

  const fields = {};
  for (const name of ["reason", "game_title", "website", "platform", "message"]) {
    const values = data.getAll(name);
    if (values.length > 1 || (values.length && typeof values[0] !== "string")) {
      return new Response("Please go back and check your form.", { status: 400 });
    }
    fields[name] = values[0] ?? "";
  }
  if (!fields.reason.trim()) return new Response("Please select a reason.", { status: 400 });

  const error = Object.values(validateContact(fields).errors).find(Boolean);
  if (error) return new Response(error + "\n\nGo back to edit your message.", { status: 422 });
}
