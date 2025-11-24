import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Conversation } from '../conversations/conversation.schema';
import { User } from '../users/user.schema';

@Schema({
  timestamps: true,
  toJSON: {
    virtuals: false,
    transform: (_doc, ret: MessageToJson) => {
      if (ret._id) {
        ret.id = ret._id.toString();
      }

      if (ret.conversationId) {
        ret.conversationId = ret.conversationId.toString();
      }

      if (ret.senderId) {
        ret.senderId = ret.senderId.toString();
      }

      delete ret._id;
      delete ret.__v;
      return ret;
    },
  },
})
export class Message {
  @Prop({
    type: Types.ObjectId,
    ref: Conversation.name,
    required: true,
  })
  conversationId: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: User.name,
    required: true,
  })
  senderId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  content: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type MessageDocument = HydratedDocument<Message>;

export const MessageSchema = SchemaFactory.createForClass(Message);

MessageSchema.index({ conversationId: 1, createdAt: -1 });

type MessageToJson = Record<string, unknown> & {
  _id?: Types.ObjectId | string;
  conversationId?: Types.ObjectId | string;
  senderId?: Types.ObjectId | string;
  __v?: unknown;
  id?: string;
};
