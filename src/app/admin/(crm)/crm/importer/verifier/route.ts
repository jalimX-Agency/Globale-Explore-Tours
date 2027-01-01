import { passOn } from "../pass-on";

/** Who each line's client already is. Thousands of lines: too many for a server action. */
export const POST = (request: Request) => passOn(request, "/imports/check");
