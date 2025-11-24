import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../app.module';
import { User, UserDocument } from '../users/user.schema';
import {
  Conversation,
  ConversationDocument,
} from '../conversations/conversation.schema';
import { Message, MessageDocument } from '../messages/message.schema';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const userModel = app.get<Model<UserDocument>>(getModelToken(User.name));
    const conversationModel = app.get<Model<ConversationDocument>>(
      getModelToken(Conversation.name),
    );
    const messageModel = app.get<Model<MessageDocument>>(
      getModelToken(Message.name),
    );

    console.log('Cleaning collections...');
    await messageModel.deleteMany({});
    await conversationModel.deleteMany({});
    await userModel.deleteMany({});

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash('123', saltRounds);

    console.log('Creating generic users...');
    const genericUsers = Array.from({ length: 80 }).map((_, index) => {
      const n = index + 1;
      return {
        username: `user${n}`,
        displayName: `user${n}Name`,
        email: `user${n}@example.com`,
        passwordHash,
      };
    });
    await userModel.insertMany(genericUsers);

    console.log('Creating talker users...');
    const talker1 = await userModel.create({
      username: 'userTalker1',
      displayName: 'userTalker1Name',
      email: 'userTalker1@example.com',
      passwordHash,
    });

    const talker2 = await userModel.create({
      username: 'userTalker2',
      displayName: 'userTalker2Name',
      email: 'userTalker2@example.com',
      passwordHash,
    });

    const conversationParticipants = [talker1._id, talker2._id].map((id) =>
      id instanceof Types.ObjectId ? id : new Types.ObjectId(id),
    );

    const participantsKey = buildParticipantsKey(
      conversationParticipants[0],
      conversationParticipants[1],
    );

    console.log('Creating conversation...');
    const conversation = await conversationModel.create({
      participants: conversationParticipants,
      participantsKey,
      lastMessageAt: new Date(),
    });

    console.log('Creating messages...');
    const messages: Partial<Message>[] = [];
    const totalPerUser = 60;
    const startDate = new Date();

    for (let i = 0; i < totalPerUser; i += 1) {
      const baseTime = startDate.getTime() + messages.length * 1000;
      messages.push({
        conversationId: new Types.ObjectId(conversation._id),
        senderId: new Types.ObjectId(talker1._id),
        content: `Message ${i + 1} from userTalker1`,
        createdAt: new Date(baseTime),
      });
      messages.push({
        conversationId: new Types.ObjectId(conversation._id),
        senderId: new Types.ObjectId(talker2._id),
        content: `Message ${i + 1} from userTalker2`,
        createdAt: new Date(baseTime + 500),
      });
    }

    if (messages.length > 0) {
      const inserted = await messageModel.insertMany(messages, {
        ordered: true,
      });
      const lastMessageDate =
        inserted[inserted.length - 1].createdAt ??
        messages[messages.length - 1].createdAt ??
        new Date();
      await conversationModel.findByIdAndUpdate(conversation._id, {
        lastMessageAt: lastMessageDate,
      });
      console.log(`Inserted ${inserted.length} messages`);
    }

    console.log('Seeding completed');
  } catch (error) {
    console.error('Seeding failed', error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

function buildParticipantsKey(a: Types.ObjectId, b: Types.ObjectId): string {
  return [a.toString(), b.toString()].sort().join('|');
}

bootstrap().catch((error) => {
  console.error('Unexpected error during seeding', error);
  process.exit(1);
});
