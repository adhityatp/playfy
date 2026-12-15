import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Job } from "../../../shared/types";
import { JOB_LOG_TTL_MS } from "../../../shared/constants";
import { api } from "../lib/api";

const ACTIVE: Job["status"][] = ["queued", "running"];

/**
 * Job aktif selalu tampil. Job yang sudah selesai/gagal/batal hanya tampil
 * 10 menit sejak update terakhir, supaya panel antrean tidak menumpuk.
 * Baris tetap tersimpan di DB (audit), hanya disembunyikan dari UI.
 */
export function visibleJobs(jobs: Job[], now: number): Job[] {
  return jobs.filter(
    (job) => ACTIVE.includes(job.status) || now - (job.updatedAt || job.createdAt) < JOB_LOG_TTL_MS,
  );
}

export interface UseJobs {
  jobs: Job[];
  loading: boolean;
  refresh: () => Promise<void>;
  cancel: (id: string) => Promise<void>;
}

export function useJobs(limit = 15): UseJobs {
  const [allJobs, setAllJobs] = useState<Job[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const sources = useRef<Map<string, EventSource>>(new Map());

  const jobs = useMemo(() => visibleJobs(allJobs, now), [allJobs, now]);

  const upsert = useCallback((job: Job) => {
    setAllJobs((current) => {
      const index = current.findIndex((item) => item.id === job.id);
      if (index === -1) return [job, ...current];
      const next = [...current];
      next[index] = job;
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.jobs(limit);
      setAllJobs(data.items);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    // Re-evaluate TTL even when no new job data arrives.
    const ticker = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(ticker);
      for (const source of sources.current.values()) source.close();
      sources.current.clear();
    };
  }, [refresh]);

  // Live progress via SSE for active jobs; closes as soon as they finish.
  useEffect(() => {
    for (const job of jobs) {
      if (!ACTIVE.includes(job.status) || sources.current.has(job.id)) continue;
      const source = new EventSource(`/api/jobs/${job.id}/events`);
      sources.current.set(job.id, source);

      const finish = (): void => {
        source.close();
        sources.current.delete(job.id);
        void api
          .job(job.id)
          .then(upsert)
          .catch(() => undefined);
      };

      source.addEventListener("progress", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as {
          status: Job["status"];
          progress: number;
          message: string;
        };
        upsert({ ...job, ...data });
      });
      source.addEventListener("state", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as {
          status: Job["status"];
          progress: number;
          message: string;
        };
        upsert({ ...job, ...data });
      });
      source.addEventListener("done", finish);
      source.addEventListener("failed", finish);
      source.onerror = finish;
    }

    for (const [id, source] of sources.current) {
      const job = jobs.find((item) => item.id === id);
      if (!job || !ACTIVE.includes(job.status)) {
        source.close();
        sources.current.delete(id);
      }
    }
  }, [jobs, upsert]);

  const cancel = useCallback(async (id: string) => {
    await api.cancelJob(id);
    await refresh();
  }, [refresh]);

  return { jobs, loading, refresh, cancel };
}
