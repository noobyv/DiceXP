import { Router, type IRouter } from "express";
import healthRouter from "./health";
import playerRouter from "./player";
import combatRouter from "./combat";
import adminRouter from "./admin";
import worldRouter from "./world";
import inventoryRouter from "./inventory";
import bankRouter from "./bank";

const router: IRouter = Router();

router.use(healthRouter);
router.use(playerRouter);
router.use(combatRouter);
router.use(adminRouter);
router.use(worldRouter);
router.use(inventoryRouter);
router.use(bankRouter);

export default router;
