import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { reconcile } from "../services/maintenance.js";

export const maintenanceRouter: Router = Router();

maintenanceRouter.post("/reconcile", requireAdmin, async (_req, res, next) => {
  try {
    res.json(await reconcile());
  } catch (error) {
    next(error);
  }
});
