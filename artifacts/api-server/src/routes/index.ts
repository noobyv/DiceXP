import { Router, type IRouter } from "express";
import healthRouter from "./health";
import playerRouter from "./player";
import combatRouter from "./combat";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(playerRouter);
router.use(combatRouter);
router.use(adminRouter);

export default router;
