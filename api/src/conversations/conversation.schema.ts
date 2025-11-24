import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { User } from '../users/user.schema';

@Schema({
  timestamps: true,
  toJSON: {
    virtuals: false,
    transform: (_doc: unknown, ret: ConversationToJson) => {
      if (ret._id) {
        ret.id = ret._id?.toString();
      }

      delete ret._id;
      delete ret.__v;
      delete ret.participantsKey;

      return ret;
    },
  },
})
export class Conversation {
  @Prop({
    type: [{ type: Types.ObjectId, ref: User.name }],
    required: true,
    validate: {
      validator: (value: Types.ObjectId[]) =>
        Array.isArray(value) && value.length === 2,
      message: 'Conversation must have exactly two participants',
    },
  })
  participants: Types.ObjectId[];

  @Prop({ type: Date, default: () => new Date() })
  lastMessageAt?: Date;

  @Prop({ required: true, unique: true })
  participantsKey: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ConversationDocument = HydratedDocument<Conversation>;

export const ConversationSchema = SchemaFactory.createForClass(Conversation);

ConversationSchema.index({ participants: 1 });
ConversationSchema.index({ participantsKey: 1 }, { unique: true });

type ConversationToJson = Record<string, unknown> & {
  _id?: Types.ObjectId | string;
  __v?: unknown;
  participantsKey?: unknown;
  id?: string;
};
