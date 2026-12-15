// Strength 2 compares letters without case, so "QAAdmin1" cannot be registered beside "qaadmin1".
// Kept apart from the models so a script can use it without registering a model, which would build indexes.
export const CASE_INSENSITIVE = { locale: "en", strength: 2 };
