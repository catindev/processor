import fs from 'node:fs';
const collection = JSON.parse(fs.readFileSync('postman/beneficiary-processor.postman_collection.json', 'utf8'));
const environment = JSON.parse(fs.readFileSync('postman/beneficiary-processor.local.postman_environment.json', 'utf8'));
if (!collection.info || !Array.isArray(collection.item)) {
  throw new Error('Postman collection shape is invalid.');
}
if (!environment.values || !Array.isArray(environment.values)) {
  throw new Error('Postman environment shape is invalid.');
}
console.log('postman artifacts ok');
