import { Router, type IRouter } from "express";
import healthRouter from "./health";
import openaiRouter from "./openai";
import jarvisRouter from "./jarvis";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/openai", openaiRouter);
router.use("/jarvis", jarvisRouter);

export default router;
