import { serveTask } from "../../../lib/backgroundWork";
import { createEarthTask } from "./earthTask";

serveTask(createEarthTask());
