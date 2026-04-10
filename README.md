# Beneficiary Processor

Processor для MVP-контура бенефициаров номинальных счетов.

Processor поднимает versioned artifact set из одной папки, исполняет шаги процесса через `rules`, `mappings`, `decisions`, `flows` и отдает наружу только transport-safe REST API:

- `POST /init`
- `POST /step`
- `POST /execute`
- `GET /health`

## Что лежит в проекте

```text
artifacts/beneficiary-validation-v1/
  artifact-set.v1.json
  flow.snapshot.v1.cjs
  rules.snapshot.v1.json
  mapping.snapshot.v1.cjs
  decision.snapshot.v1.cjs
  custom-operators.v1.cjs
```

Это обязательное правило для первой версии: **все артефакты одного набора лежат в одной папке**.

Manifest набора находится в той же папке и описывает относительные имена файлов.

## Artifact set

- `artifactSetId`: `beneficiary.fl_resident.validation.mvp`
- `artifactSetVersion`: `v1`
- flow: `RULES -> MAPPINGS -> DECISIONS -> SWITCH -> TERMINAL`

## API

### `POST /init`

Создает initial `ProcessState`.

Пример запроса:

```json
{
  "processId": "12345",
  "application": {
    "payload": {
      "beneficiary": {
        "type": "FL_RESIDENT"
      }
    },
    "context": {
      "currentDate": "2026-04-09"
    }
  }
}
```

Ответ: полный `ProcessState`.

### `POST /step`

Принимает **полный `ProcessState`** и возвращает нормализованный текущий шаг.

`/step` является transport facade над `flows.plan(...)`. Host не должен интерпретировать DSL semantics вручную и не должен использовать `selectedNextStepId` из ROUTE/SWITCH как инструкцию к действию.

### `POST /execute`

Принимает **полный `ProcessState`** и возвращает **только новый `ProcessState`**.

Это host-facing convenience facade над продвижением текущего `PROCESS`-шага:

- для `RULES/MAPPINGS/DECISIONS` выполняет runtime + reduce
- для `ROUTE/SWITCH` выполняет только reduce
- для `EFFECT/WAIT/TERMINAL` возвращает `409`

Никакой отдельный `output` наружу не отдается.

### `GET /health`

Возвращает технический health-check и информацию о загруженном artifact set.

Пример ответа:

```json
{
  "status": "ok",
  "artifactSetId": "beneficiary.fl_resident.validation.mvp",
  "artifactSetVersion": "v1",
  "flowId": "beneficiary.fl_resident.validation.mvp"
}
```

## Local development

Требования:

- Node.js `>= 20.19.0`
- npm

### Установка

```bash
npm install
```

### Запуск локально

```bash
npm start
```

По умолчанию сервис поднимется на `http://localhost:3000`.

### Переменные окружения

```bash
PORT=3000
PROCESSOR_ARTIFACT_DIR=./artifacts/beneficiary-validation-v1
PROCESSOR_ARTIFACT_SET=artifact-set.v1.json
PROCESSOR_TRACE_MODE=off
```

### Примеры curl

Health:

```bash
curl http://localhost:3000/health
```

Init:

```bash
curl -X POST http://localhost:3000/init \
  -H 'Content-Type: application/json' \
  -d @tests/fixtures/init-approve.init-body.json
```

### Как быстро прогнать руками без Postman

1. Сформировать body для `/init` из sample fixture:
   - `payload` берем из sample `payload`
   - `context` берем из sample `context.currentDate`
2. Отправить `/init`
3. Тело ответа сохранить в файл `state.json`
4. Отправить `POST /step` с телом из `state.json`
5. Отправить `POST /execute` с тем же `state.json`
6. Повторять `step -> execute` до тех пор, пока очередной ответ `/execute` не вернет `state.status = COMPLETE` или `FAIL`

## Тесты

### Unit/integration tests

```bash
npm test
```

Что проверяется:

- health endpoint
- clean approve
- approve with warnings
- validation reject
- compliance reject
- идемпотентность `/step`
- invalid init body без `application.context`
- malformed state без `processId`
- `/step` на terminal state
- `/execute` на terminal state
- обязательный `version` в state
- `traceMode` как `off|basic|verbose`
- state с несогласованными `currentStep*` metadata
- state с `currentStepId`, которого нет в prepared flow
- `/execute` на non-PROCESS current step
- `SWITCH` без разрешенного decision outcome

### Сквозной прогон всех sample-сценариев rules

```bash
npm run test:lifecycle
```

Результат сохраняется в:

```text
tests/lifecycle-all-results.json
```

## Тест-кейсы

В проекте используются 4 базовых сценария.

1. **Clean approve**
   - source fixture: `tests/fixtures/init-approve.json`
   - ожидаемо: `COMPLETE / APPROVE`

2. **Approve with warnings**
   - source fixture: `tests/fixtures/init-approve-with-warnings.json`
   - ожидаемо: `COMPLETE / APPROVE`

3. **Validation reject**
   - source fixture: `tests/fixtures/init-validation-reject.json`
   - ожидаемо: `FAIL / REJECT`

4. **Compliance reject**
   - source fixture: `tests/fixtures/init-compliance-reject.json`
   - ожидаемо: `FAIL / REJECT`

Полный набор sample-кейсов rules лежит в:

```text
tests/fixtures/rules-samples/
```

## Postman

В проекте есть готовые artifacts для Postman:

```text
postman/beneficiary-processor.postman_collection.json
postman/beneficiary-processor.local.postman_environment.json
```

### Как тестировать через Postman

1. Запустить сервис локально:

```bash
npm start
```

2. Импортировать в Postman:
   - `postman/beneficiary-processor.postman_collection.json`
   - `postman/beneficiary-processor.local.postman_environment.json`

3. Выбрать environment `Beneficiary Processor Local`

4. Убедиться, что `baseUrl = http://localhost:3000`

5. Сначала выполнить request `Health`

6. Для happy-path запускай **одну scenario folder целиком сверху вниз**:
   - `01 Clean approve`
   - `02 Approve with warnings`
   - `03 Validation reject`
   - `04 Compliance reject`

7. Для проверки контрактов ошибок запускай отдельные error-folder'ы:
   - `10 Error init missing application.context`
   - `11 Error execute malformed state missing processId`
   - `12 Error step on terminal state`
   - `13 Error execute on terminal state`
   - `14 Error inconsistent currentStep metadata`
   - `15 Error missing currentStepId in preparedFlow`
   - `16 Error execute on non-PROCESS step`
   - `17 Error switch without decision outcome`

Внутри folder уже собрана нужная последовательность:

- `Init`
- `Step 1`
- `Execute 1`
- `Step 2`
- `Execute 2`
- `Step 3`
- `Execute 3`
- `Step 4`
- `Execute 4`

Коллекция сама сохраняет текущее состояние процесса в переменную `processState`.

Финальный request `Execute 4` в каждом folder проверяет ожидаемый terminal outcome.

### Проверка postman artifacts

```bash
npm run test:postman
```

## Практические проверки error contract

Для текущего эксперимента с Processor главная цель — прощупать на практике, какие ошибки жизненного цикла уже сейчас полезно зафиксировать для будущего пакета `process`.

В первую очередь здесь проверяются такие классы ошибок:

- **transport/input errors**
  - невалидное тело `/init`
  - невалидный shape `ProcessState`
- **runtime lifecycle misuse**
  - вызов `/step` на terminal state
  - вызов `/execute` на terminal state
  - попытка исполнить non-PROCESS current step
- **runtime state consistency errors**
  - несогласованные `currentStepId/currentStepType/currentStepSubtype`
  - `currentStepId`, которого нет в prepared flow
- **runtime flow resolution errors**
  - `SWITCH`, у которого отсутствует разрешенный outcome в `context.decisions`

Эти проверки полезны тем, что они дают фактический материал для будущего error contract пакета `process`: где достаточно `400`, где нужен `409`, где должен пробрасываться `XRuntimeError`, а где ошибка должна оставаться чисто transport-level.

## Docker

### Сборка контейнера

```bash
docker build -t beneficiary-processor-v1:local .
```

### Запуск контейнера локально

```bash
docker run --rm -p 3000:3000 \
  -e PORT=3000 \
  -e PROCESSOR_ARTIFACT_DIR=/app/artifacts/beneficiary-validation-v1 \
  -e PROCESSOR_ARTIFACT_SET=artifact-set.v1.json \
  -e PROCESSOR_TRACE_MODE=off \
  beneficiary-processor-v1:local
```

### Проверка контейнера

```bash
curl http://localhost:3000/health
```

## Kubernetes

Манифесты лежат в папке:

```text
k8s/
  deployment.yaml
  service.yaml
```

### Как деплоить в Kubernetes

1. Собрать и запушить образ:

```bash
docker build -t your-registry/beneficiary-processor-v1:latest .
docker push your-registry/beneficiary-processor-v1:latest
```

2. В файле `k8s/deployment.yaml` заменить:

```text
your-registry/beneficiary-processor-v1:latest
```

на свой image.

3. Применить манифесты:

```bash
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
```

4. Проверить rollout:

```bash
kubectl rollout status deployment/beneficiary-processor-v1
```

5. Проверить pod:

```bash
kubectl get pods -l app=beneficiary-processor-v1
```

6. Проверить health:

```bash
kubectl port-forward deployment/beneficiary-processor-v1 3000:3000
curl http://localhost:3000/health
```

## Про версионирование артефактов

Артефакты версионируются по именам файлов и по manifest:

- `artifact-set.v1.json`
- `flow.snapshot.v1.cjs`
- `rules.snapshot.v1.json`
- `mapping.snapshot.v1.cjs`
- `decision.snapshot.v1.cjs`
- `custom-operators.v1.cjs`

Если изменился только `rules`, можно заменить только `rules.snapshot.v1.json` и перезапустить сервис.

Если меняется стык между артефактами, лучше поднимать новый набор, например `v2`, в отдельной папке.

## Ограничения первой версии

- только внутренний happy-path без `EFFECT/WAIT`
- только `FL_RESIDENT`
- только один artifact set `v1`
- Processor работает как stateless runtime поверх внешнего persistence у Host
