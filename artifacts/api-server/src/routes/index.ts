import { Router, type IRouter } from "express";
import healthRouter from "./health";
import playerRouter from "./player";
import combatRouter from "./combat";

const router: IRouter = Router();

router.use(healthRouter);
router.use(playerRouter);
router.use(combatRouter);

export default router;
