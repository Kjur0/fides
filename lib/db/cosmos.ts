import "server-only"

import { CosmosClient, type Container, type Database } from "@azure/cosmos"
import https from "node:https"

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

const COSMOS_ENDPOINT = requireEnv("COSMOS_ENDPOINT")
const COSMOS_KEY = requireEnv("COSMOS_KEY")
const COSMOS_DATABASE_ID = process.env.COSMOS_DATABASE_ID?.trim() || "fides"

export type BoxStatus = "draft" | "open" | "closed" | "tallied"

export interface BoxReceipt {
  state: "SEALED" | "CLOSED"
  digestHex: string
  gpgSignature: string
  signerFingerprint?: string
  declaredAlgorithm?: string
  signedAt: string
}

export interface BoxDoc {
  id: string // boxId
  slug: string
  title: string
  status: BoxStatus
  seats: number // Number of winners to elect via STV (e.g. 1..9)
  candidates: string[]
  kemPublicKeyB64: string // ML-KEM-768 public key for sealing ballots
  passVerifyKeyB64: string // ML-DSA-65 public key for verifying ballot passes
  ballotsIssued: number
  sealReceipt?: BoxReceipt
  closeReceipt?: BoxReceipt
  createdAt: string
}

export interface BallotDoc {
  id: string // SHA3-256 hex of ballotNonce (enforces single submission via CreateItem -> 409)
  boxId: string // Partition key (/boxId)
  passSignatureB64: string
  kemCiphertextB64: string
  ivB64: string
  authTagB64: string
  ciphertextB64: string
}

export interface VoterDoc {
  id: string // Entra oid
  votedIn: string[] // boxIds where a ballot pass was issued
}

export interface VoterOverrideDoc {
  id: string // Entra oid
  allowed: boolean
  reason?: string
}

export interface AdminOtpDoc {
  id: "otp_challenge"
  otpHashHex: string
  expiresAt: number
}

export interface CommitteeResetDoc {
  id: "committee_reset"
  codeHashHex: string
  createdAt: string
}

export type AdminDoc = AdminOtpDoc | CommitteeResetDoc

export interface CommitteeMember {
  memberId: string
  label: string
  role: "lead" | "member"
  keyIdOrFingerprint?: string
}

export interface CommitteeDoc {
  id: "active_committee"
  members: CommitteeMember[]
  leadId: string
  publicKeyArmored: string // Editable PK with subkeys & UIDs; inactive if reset
  publicKeyActive: boolean
  declaredAlgorithmPolicy?: string
  updatedAt: string
}

export interface CommitteeInviteDoc {
  id: string // SHA3-256 hex of invite code
  createdAt: string
  used: boolean
}

export interface PublishedResultDoc {
  id: string // boxId
  boxId: string
  title: string
  seats: number
  candidates: string[]
  electedCandidates: string[]
  ballotsIssued: number
  ballotsSubmitted: number
  validBallots: number
  invalidBallots: number
  ballotsLost: number
  tallyDigestHex: string
  leadGpgSignature: string
  publishedAt: string
}

export interface FidesContainers {
  boxes: Container
  ballots: Container
  voters: Container
  voterOverrides: Container
  admin: Container
  committee: Container
  results: Container
}

const CONTAINER_SPECS: ReadonlyArray<{
  key: keyof FidesContainers
  id: string
  partitionKey: string
}> = [
  { key: "boxes", id: "boxes", partitionKey: "/id" },
  { key: "ballots", id: "ballots", partitionKey: "/boxId" },
  { key: "voters", id: "voters", partitionKey: "/id" },
  { key: "voterOverrides", id: "voter_overrides", partitionKey: "/id" },
  { key: "admin", id: "admin", partitionKey: "/id" },
  { key: "committee", id: "committee", partitionKey: "/id" },
  { key: "results", id: "results", partitionKey: "/id" },
]

let cachedClient: CosmosClient | null = null
let cachedDatabase: Database | null = null
let cachedContainers: FidesContainers | null = null
let initPromise: Promise<FidesContainers> | null = null

function getClient(): CosmosClient {
  if (cachedClient) return cachedClient

  const isLocalEmulator =
    COSMOS_ENDPOINT.startsWith("https://localhost:") ||
    COSMOS_ENDPOINT.startsWith("https://127.0.0.1:")

  cachedClient = new CosmosClient({
    endpoint: COSMOS_ENDPOINT,
    key: COSMOS_KEY,
    ...(isLocalEmulator
      ? {
          agent: new https.Agent({ rejectUnauthorized: false }),
          connectionPolicy: {
            enableEndpointDiscovery: false,
          },
        }
      : {}),
  })

  return cachedClient
}

async function ensureDatabaseAndContainers(): Promise<FidesContainers> {
  const client = getClient()
  const { database } = await client.databases.createIfNotExists({
    id: COSMOS_DATABASE_ID,
  })
  cachedDatabase = database

  const entries = await Promise.all(
    CONTAINER_SPECS.map(async (spec) => {
      const { container } = await database.containers.createIfNotExists({
        id: spec.id,
        partitionKey: { paths: [spec.partitionKey] },
      })
      return [spec.key, container] as const
    })
  )

  const containers = Object.fromEntries(entries) as unknown as FidesContainers
  cachedContainers = containers
  return containers
}

export async function getContainers(): Promise<FidesContainers> {
  if (cachedContainers) return cachedContainers
  if (!initPromise) {
    initPromise = ensureDatabaseAndContainers().catch((err) => {
      initPromise = null
      throw err
    })
  }
  return initPromise
}

export async function getDatabase(): Promise<Database> {
  if (cachedDatabase) return cachedDatabase
  await getContainers()
  return cachedDatabase!
}

export function isCosmosConflictError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const err = error as { code?: number | string; statusCode?: number }
  return err.code === 409 || err.code === "409" || err.statusCode === 409
}

export function isCosmosNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const err = error as { code?: number | string; statusCode?: number }
  return err.code === 404 || err.code === "404" || err.statusCode === 404
}
