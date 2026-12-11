export const config = {
  port: Number(process.env.PORT || 8080),
  nodeEnv: process.env.NODE_ENV || 'development',
  awsRegion: (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1').trim(),
  cognitoUserPoolId: (process.env.COGNITO_USER_POOL_ID || '').trim(),
  cognitoClientId: (process.env.COGNITO_CLIENT_ID || '').trim(),
  cognitoClientSecret: (process.env.COGNITO_CLIENT_SECRET || '').trim(),
  dynamoTableName: (process.env.DYNAMODB_TABLE_NAME || 'scheme_sathi_users').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiDefaultModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
};

export function isCognitoConfigured() {
  return Boolean(config.awsRegion && config.cognitoUserPoolId && config.cognitoClientId);
}

export function isDynamoConfigured() {
  return Boolean(config.awsRegion && config.dynamoTableName);
}

export function isGeminiConfigured() {
  return Boolean(config.geminiApiKey);
}
