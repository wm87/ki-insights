import { serveTask } from "../../../lib/backgroundWork";
import { createFleetTask } from "./fleetTask";

serveTask(createFleetTask());
