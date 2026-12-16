import { connection } from "next/server";
import { LoginView } from "./login-view";
import { LOGIN_PHOTOS } from "./photos";

// Random on purpose: a different destination per visit. Runs on the server per request (see
// connection() below), never frozen into the build.
function pickPhoto() {
  return LOGIN_PHOTOS[Math.floor(Math.random() * LOGIN_PHOTOS.length)];
}

export default async function AdminLoginPage() {
  await connection();
  return <LoginView photo={pickPhoto()} />;
}
