# Storage contracts
See server/db.js. Mongoose adds timestamps. IDs in references are serialized ObjectId strings.

| Collection | Fields and access |
|---|---|
| users | Unique normalized email, bcrypt password excluded by default |
| projects | Indexed owner, name, unique hidden key digest, window seconds, threshold milliseconds, last evaluation including per-trial predictions |
| spans | Unique project + traceId + spanId, optional parent and run, service, operation, epoch start, measured duration, code, error, timeout. Indexes on project plus start, service/start and run |
| runs | Project + descending creation timestamp, validated config, completed request and error counters, state, progress and elapsed milliseconds |
| catalog | Optional demo SKU document. A findOne miss still performs a Mongo request |

Service lists, live metrics and dependencies are derived from spans. One trusted Joblib bundle per project holds forests and metadata. Deletion blocks active workloads and removes runs, spans and models before removing a project. This crosses stores without a transaction. A failed cleanup may need retry, late exports can race deletion, and ML must be reachable. Back up volumes together. No automatic expiry.

## Detector versions
The Joblib metadata for each newly trained service includes detector, latencyLimit in ms, validation cutoff, median training score and mean self-time baseline. Bundles without latencyLimit keep forest-only behavior. Training replaces the project bundle. A completed benchmark saves the latest evaluation in MongoDB, including ranked service evidence. Live decisions are computed on demand. Changing chart buckets or the fixed benchmark threshold leaves the saved bundle unchanged.
