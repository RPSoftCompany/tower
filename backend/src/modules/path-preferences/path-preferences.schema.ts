import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

// Pinned and recent paths of one member: base names and values only
@Schema({ _id: false })
export class SavedPath {
  @Prop({
    type: [{ _id: false, base: String, value: String }],
    required: true,
  })
  path: Array<{ base: string; value: string }>;

  @Prop({ required: true })
  at: Date;
}

const SavedPathSchema = SchemaFactory.createForClass(SavedPath);

@Schema({ collection: 'pathPreference' })
export class PathPreference {
  @Prop({ type: Types.ObjectId, required: true, unique: true })
  member: Types.ObjectId;

  @Prop({ type: [SavedPathSchema], default: [] })
  pinned: SavedPath[];

  @Prop({ type: [SavedPathSchema], default: [] })
  recent: SavedPath[];
}

export type PathPreferenceDocument = HydratedDocument<PathPreference>;
export const PathPreferenceSchema =
  SchemaFactory.createForClass(PathPreference);
