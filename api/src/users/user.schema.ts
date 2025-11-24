import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret: UserToJson) => {
      ret.id = ret._id?.toString();
      delete ret._id;
      delete ret.__v;
      delete ret.passwordHash;
      return ret;
    },
  },
})
export class User {
  @Prop({ required: true, unique: true, trim: true })
  username: string;

  @Prop({ required: true, trim: true })
  displayName: string;

  @Prop({ unique: true, sparse: true, trim: true })
  email: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

type UserToJson = Record<string, unknown> & {
  _id?: Types.ObjectId | string;
  __v?: unknown;
  passwordHash?: unknown;
  id?: string;
};
