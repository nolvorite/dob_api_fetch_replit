import { Router, type IRouter } from "express";
import healthRouter from "./health";
import ll97EntriesRouter from "./ll97-entries";

const router: IRouter = Router();

router.use(healthRouter);
router.use(ll97EntriesRouter);

export default router;
