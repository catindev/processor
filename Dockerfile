FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
RUN npm install --omit=dev --no-fund --no-audit
COPY src ./src
COPY artifacts ./artifacts
COPY postman ./postman
COPY tests ./tests
COPY k8s ./k8s
COPY README.md ./README.md
ENV PORT=3000 \
    PROCESSOR_ARTIFACT_DIR=/app/artifacts/beneficiary-validation-v1 \
    PROCESSOR_ARTIFACT_SET=artifact-set.v1.json \
    PROCESSOR_TRACE_MODE=off
EXPOSE 3000
CMD ["npm", "start"]
