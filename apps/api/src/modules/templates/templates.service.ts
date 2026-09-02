import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, In } from "typeorm";
import { TemplateEntity, IrAssetEntity } from "../../database/entities/all-entities";
import { SAVE_TEMPLATE_BODY_SCHEMA, TEMPLATE_RO_SCHEMA, type SaveTemplateBody, type TemplateRO } from "@airtone/shared";

function toRO(t: TemplateEntity): TemplateRO {
  return TEMPLATE_RO_SCHEMA.parse({
    id: t.id, kind: t.kind, name: t.name, description: t.description,
    accent: t.accent, payload_json: t.payload_json ?? {}, builtin: !!t.builtin,
    created_at: t.created_at?.toISOString(),
  });
}

@Injectable()
export class TemplatesService {
  constructor(
    @InjectRepository(TemplateEntity) private readonly tplRepo: Repository<TemplateEntity>,
    @InjectRepository(IrAssetEntity) private readonly irRepo: Repository<IrAssetEntity>,
  ) {}

  async list(kind: TemplateRO["kind"] | undefined): Promise<TemplateRO[]> {
    const items = await this.tplRepo.find({
      where: kind ? { kind } : undefined,
      order: { builtin: "DESC" as any, created_at: "DESC" as any },
    });
    return items.map(toRO);
  }

  async save(body: SaveTemplateBody): Promise<TemplateRO> {
    const b = SAVE_TEMPLATE_BODY_SCHEMA.parse(body);
    const t = await this.tplRepo.save(this.tplRepo.create({
      kind: b.kind, name: b.name, description: b.description, accent: b.accent,
      payload_json: b.payload_json, builtin: false,
    }));
    return toRO(t);
  }

  async listIr(): Promise<any[]> {
    const items = await this.irRepo.find({ order: { id: "ASC" as any } });
    return items.map(x => ({ id: x.id, name: x.name, description: x.description, accent: x.accent, kind: x.kind, duration_sec: x.duration_sec, preview_url: x.preview_url, builtin: x.builtin }));
  }
}
