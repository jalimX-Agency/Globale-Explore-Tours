// Server-only: draws the QR code of a two-factor setup, so the secret never goes to an outside service.
import qrcode from "qrcode-generator";
import type { TwoFactorSetup } from "./account";

export function withQr<T extends { uri: string }>(setup: T): T & Pick<TwoFactorSetup, "qr"> {
  const code = qrcode(0, "M");
  code.addData(setup.uri);
  code.make();
  const size = code.getModuleCount();
  let d = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return { ...setup, qr: { d, size } };
}
