import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { getServerEnv } from "~/config/env.server";

getServerEnv();

export default createServerEntry({
  fetch(request) {
    return handler.fetch(request);
  },
});
