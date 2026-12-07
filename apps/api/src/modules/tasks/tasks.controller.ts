import { Controller, Delete, Get, Param, Query } from "@nestjs/common";
import { TasksService } from "./tasks.service";
import type { ListTaskQuery } from "@airtone/shared";

@Controller("tasks")
export class TasksController {
  constructor(private readonly svc: TasksService) {}

  @Get("/")
  list(@Query() q: ListTaskQuery) { return this.svc.list(q); }

  @Get("/dashboard")
  dashboard() { return this.svc.dashboard(); }

  @Get("/:id")
  detail(@Param("id") id: string) { return this.svc.detail(id); }

  @Delete("/:id/cancel")
  cancel(@Param("id") id: string) { return this.svc.cancel(id); }

  @Delete("/:id")
  remove(@Param("id") id: string) { return this.svc.remove(id); }
}
