import { bootstrapSimulator } from "@simulators/simulator-core";
import { MessagingModule } from "./messaging.module.js";

await bootstrapSimulator(MessagingModule);
