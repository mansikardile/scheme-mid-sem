import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { config } from './config.mjs';

const ddbClient = new DynamoDBClient({ region: config.awsRegion });
const docClient = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: {
    removeUndefinedValues: true,
    convertEmptyValues: false,
  },
});

/**
 * Strip internal DB-only fields before returning a UserProfile to the browser.
 */
function toPublicProfile(item) {
  if (!item) return null;
  const { savedSchemes: _saved, ...rest } = item;
  return {
    id: rest.userId || rest.id,
    email: rest.email || '',
    fullName: rest.fullName || '',
    phone: rest.phone,
    isEmailVerified: Boolean(rest.isEmailVerified ?? true),
    selectedCategory: rest.selectedCategory || 'student',
    secondaryCategories: rest.secondaryCategories,
    answers: rest.answers || {},
    hasCompletedQuestionnaire: Boolean(rest.hasCompletedQuestionnaire),
    createdAt: rest.createdAt || new Date().toISOString(),
    updatedAt: rest.updatedAt || new Date().toISOString(),
  };
}

export async function getUserRecord(userId) {
  const res = await docClient.send(
    new GetCommand({
      TableName: config.dynamoTableName,
      Key: { userId },
    })
  );
  return res.Item || null;
}

export async function getUserProfileAndSaved(userId) {
  const item = await getUserRecord(userId);
  if (!item) {
    return { profile: null, savedSchemes: [] };
  }
  return {
    profile: toPublicProfile(item),
    savedSchemes: Array.isArray(item.savedSchemes) ? item.savedSchemes : [],
  };
}

/**
 * Ensure a DynamoDB item exists for a Cognito-authenticated user.
 * Creates the initial profile lazily on first login/verification if missing.
 */
export async function ensureUserProfile(userId, defaults = {}) {
  const existing = await getUserRecord(userId);
  if (existing) {
    return {
      profile: toPublicProfile(existing),
      savedSchemes: Array.isArray(existing.savedSchemes) ? existing.savedSchemes : [],
    };
  }

  const now = new Date().toISOString();
  const category = defaults.selectedCategory || 'farmer';
  const newItem = {
    userId,
    id: userId,
    email: (defaults.email || '').toLowerCase().trim(),
    fullName: (defaults.fullName || 'Citizen').trim(),
    isEmailVerified: true,
    selectedCategory: category,
    answers: defaults.answers || { category },
    hasCompletedQuestionnaire: Boolean(defaults.hasCompletedQuestionnaire),
    savedSchemes: [],
    createdAt: now,
    updatedAt: now,
  };

  try {
    await docClient.send(
      new PutCommand({
        TableName: config.dynamoTableName,
        Item: newItem,
        ConditionExpression: 'attribute_not_exists(userId)',
      })
    );
  } catch (err) {
    if (err?.name !== 'ConditionalCheckFailedException') {
      throw err;
    }
    const raceExisting = await getUserRecord(userId);
    if (raceExisting) {
      return {
        profile: toPublicProfile(raceExisting),
        savedSchemes: Array.isArray(raceExisting.savedSchemes) ? raceExisting.savedSchemes : [],
      };
    }
  }

  return {
    profile: toPublicProfile(newItem),
    savedSchemes: [],
  };
}

export async function saveUserProfile(userId, profileData) {
  const now = new Date().toISOString();
  const existing = await getUserRecord(userId);

  const mergedAnswers = profileData?.answers && typeof profileData.answers === 'object'
    ? profileData.answers
    : existing?.answers || {};

  const updatedItem = {
    userId,
    id: userId,
    email: (profileData?.email || existing?.email || '').toLowerCase().trim(),
    fullName: (profileData?.fullName || existing?.fullName || 'Citizen').trim(),
    phone: profileData?.phone ?? existing?.phone,
    isEmailVerified: Boolean(profileData?.isEmailVerified ?? existing?.isEmailVerified ?? true),
    selectedCategory: profileData?.selectedCategory || existing?.selectedCategory || 'farmer',
    secondaryCategories: profileData?.secondaryCategories ?? existing?.secondaryCategories,
    answers: mergedAnswers,
    hasCompletedQuestionnaire: Boolean(
      profileData?.hasCompletedQuestionnaire ?? existing?.hasCompletedQuestionnaire
    ),
    savedSchemes: Array.isArray(existing?.savedSchemes) ? existing.savedSchemes : [],
    createdAt: existing?.createdAt || profileData?.createdAt || now,
    updatedAt: now,
  };

  await docClient.send(
    new PutCommand({
      TableName: config.dynamoTableName,
      Item: updatedItem,
    })
  );

  return toPublicProfile(updatedItem);
}

export async function getSavedSchemes(userId) {
  const item = await getUserRecord(userId);
  return Array.isArray(item?.savedSchemes) ? item.savedSchemes : [];
}

export async function saveSavedSchemes(userId, schemeIds) {
  const cleanIds = Array.isArray(schemeIds)
    ? [...new Set(schemeIds.filter((id) => typeof id === 'string' && id.trim().length > 0))]
    : [];

  const now = new Date().toISOString();
  const existing = await getUserRecord(userId);
  if (!existing) {
    await ensureUserProfile(userId);
  }

  await docClient.send(
    new UpdateCommand({
      TableName: config.dynamoTableName,
      Key: { userId },
      UpdateExpression: 'SET savedSchemes = :s, updatedAt = :u',
      ExpressionAttributeValues: {
        ':s': cleanIds,
        ':u': now,
      },
    })
  );

  return cleanIds;
}
