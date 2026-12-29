import { handler, methodDenied } from "@/lib/chat/handler";

export const runtime = "nodejs";
export const POST = handler("create");
export { methodDenied as GET, methodDenied as HEAD, methodDenied as OPTIONS,
  methodDenied as PUT, methodDenied as PATCH, methodDenied as DELETE };
