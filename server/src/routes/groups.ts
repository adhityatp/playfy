import { Router } from "express";
import { badRequest } from "../lib/errors.js";
import { readGate, requireAdmin } from "../middleware/auth.js";
import {
  addTracksToGroup,
  createGroup,
  deleteGroup,
  getGroup,
  groupTracks,
  listGroups,
  removeTrackFromGroup,
  reorderGroup,
  updateGroup,
} from "../services/groups.js";

export const groupsRouter: Router = Router();

function bodyIds(body: unknown): string[] {
  const value = (body as { trackIds?: unknown }).trackIds;
  if (!Array.isArray(value)) throw badRequest("trackIds harus berupa array.", "INVALID_TRACK_IDS");
  return value.filter((item): item is string => typeof item === "string");
}

groupsRouter.get("/", readGate, (_req, res, next) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(listGroups());
  } catch (error) {
    next(error);
  }
});

groupsRouter.post("/", requireAdmin, (req, res, next) => {
  try {
    const body = req.body as { name?: unknown; description?: unknown };
    if (typeof body.name !== "string") throw badRequest("Nama grup wajib diisi.", "INVALID_GROUP_NAME");
    const group = createGroup({
      name: body.name,
      description: typeof body.description === "string" ? body.description : null,
    });
    res.status(201).json(group);
  } catch (error) {
    next(error);
  }
});

groupsRouter.get("/:id", readGate, (req, res, next) => {
  try {
    const group = getGroup(req.params.id);
    if (!group) {
      res.status(404).json({ error: "Grup tidak ditemukan.", code: "GROUP_NOT_FOUND" });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...group, tracks: groupTracks(req.params.id) });
  } catch (error) {
    next(error);
  }
});

groupsRouter.patch("/:id", requireAdmin, (req, res, next) => {
  try {
    const body = req.body as { name?: unknown; description?: unknown; coverTrackId?: unknown };
    res.json(
      updateGroup(req.params.id, {
        name: typeof body.name === "string" ? body.name : undefined,
        description:
          body.description === null || typeof body.description === "string"
            ? (body.description as string | null)
            : undefined,
        coverTrackId:
          body.coverTrackId === null || typeof body.coverTrackId === "string"
            ? (body.coverTrackId as string | null)
            : undefined,
      }),
    );
  } catch (error) {
    next(error);
  }
});

groupsRouter.delete("/:id", requireAdmin, (req, res, next) => {
  try {
    deleteGroup(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

groupsRouter.post("/:id/tracks", requireAdmin, (req, res, next) => {
  try {
    res.json(addTracksToGroup(req.params.id, bodyIds(req.body)));
  } catch (error) {
    next(error);
  }
});

groupsRouter.delete("/:id/tracks/:trackId", requireAdmin, (req, res, next) => {
  try {
    removeTrackFromGroup(req.params.id, req.params.trackId);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

groupsRouter.patch("/:id/order", requireAdmin, (req, res, next) => {
  try {
    reorderGroup(req.params.id, bodyIds(req.body));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
