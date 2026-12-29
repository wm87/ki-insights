import { serveTask } from "../../../lib/backgroundWork";
import { createBallTask } from "./ballTask";

serveTask(createBallTask());
