# Project *fides*
A smart voting platform implementing Single Transferable Vote (STV) using blind signatures.

`fides` replicates the physical ballot box workflow digitally—separating voter eligibility verification from ballot casting so that no vote can be linked back to a student, while keeping ballots sealed until polls officially close.

## Core principles

* **Privacy**: Voter identity is never linked to their ballot.
* **Designed inconvenience**: SOme inconveniences by design to ensure safety and security 

## Technologies used

* Next.js as the framework
* Azure CosmosDB for database
* Entra ID for authentication (via SSO)

## Algorithms used

* `ML-KEM-768`
* `ML-DSA-65`
* `AES-256-GCM`
* `SHA-3-256`

## Voting flow

```mermaid
sequenceDiagram
    actor User as Voter (Browser)
    participant Entra as Entra ID (SSO)
    participant Server as Server (Next.js + Cosmos DB)

    %% 1. Identity Verification
    User->>Entra: 1. Sign in with school account
    Entra-->>User: 2. Return SSO Identity Token

    %% 2. Eligibility Check
    User->>Server: 3. Check active elections & eligibility
    Server->>Server: 4. Verify student in VoterRegistry
    Server-->>User: 5. Active ballots + eligibility status

    %% 3. Ballot Issuance (Signing the Roll)
    Note over User: 6. Generate random ballot token<br/>and blind it locally
    User->>Server: 7. Request ballot (blinded token)
    Server->>Server: 8. Mark voter as "voted" in VoterRegistry<br/>& sign blinded token
    Server-->>User: 9. Signed blind token + Election Public Key

    %% 4. Voting Booth & Sealed Urn
    Note over User: 10. Unblind token, rank candidates (STV),<br/>& encrypt ballot with Election Public Key
    User->>Server: 11. Cast sealed ballot + unblinded token (No User ID)
    Server->>Server: 12. Verify signature, check token unused,<br/>& store ciphertext in BallotPool
    Server-->>User: 13. Cast confirmation receipt

    %% 5. Opening the Urn
    Note over Server: 14. After polls close: decrypt BallotPool<br/>with Election Private Key & run STV tally
```