import { bootstrapSimulator } from "@simulators/simulator-core";
import { PayklikModule } from "./payklik.module.js";

await bootstrapSimulator(PayklikModule);
