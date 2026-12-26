import {
  Box,
  Button,
  Dialog,
  Field,
  Flex,
  Grid,
  Link,
  LinkButton,
  SingleSelect,
  SingleSelectOption,
  Status as StatusBadge,
  Table,
  Tbody,
  Td,
  TextInput,
  Th,
  Thead,
  Tr,
  Typography,
} from "@strapi/design-system";
import { CheckCircle, Duplicate, ExternalLink, WarningCircle } from "@strapi/icons";
import {
  ConfirmDialog,
  Layouts,
  Page,
  useClipboard,
  useFetchClient,
  useNotification,
} from "@strapi/strapi/admin";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import type { Check, Collection } from "../../server/src/check";
import type { Status } from "../../server/src/status";
import { Logo } from "./Logo";

// Opens the signed-in Workspace; the app may use `connect` to go straight to the Strapi card.
const INTEGRATIONS = "https://app.getblogfast.com/home?connect=strapi";
const DOCS = "https://getblogfast.com/docs/integrations/strapi";

const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Something went wrong. Try again.";

function Section({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box background="neutral0" hasRadius shadow="filterShadow" padding={6} tag="section">
      <Flex direction="column" alignItems="stretch" gap={4}>
        <Flex justifyContent="space-between">
          <Typography variant="delta" tag="h2">
            {title}
          </Typography>
          {badge}
        </Flex>
        {children}
      </Flex>
    </Box>
  );
}

function CheckRow({ check }: { check: Check }) {
  const ok = check.state === "ok";
  return (
    <Flex gap={3} tag="li" alignItems="flex-start">
      <Box paddingTop="2px">
        {ok ? (
          <CheckCircle fill="success600" aria-label="Ready" />
        ) : (
          <WarningCircle
            fill={check.state === "fix" ? "danger600" : "warning600"}
            aria-label={check.state === "fix" ? "Needs a fix" : "Recommended"}
          />
        )}
      </Box>
      <Box width="140px" shrink={0}>
        <Typography fontWeight="semiBold">{check.label}</Typography>
      </Box>
      <Typography textColor={ok ? "neutral600" : "neutral800"}>{check.detail}</Typography>
    </Flex>
  );
}

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { copy } = useClipboard();
  const { toggleNotification } = useNotification();
  return (
    <Field.Root name={label} hint={hint}>
      <Field.Label>{label}</Field.Label>
      <Flex gap={2}>
        <Box flex="1">
          <TextInput readOnly value={value} aria-label={label} />
        </Box>
        <Button
          variant="secondary"
          size="L"
          startIcon={<Duplicate />}
          onClick={async () => {
            const copied = await copy(value);
            toggleNotification({
              type: copied ? "success" : "warning",
              message: copied ? `${label} copied` : "Select the text and copy it yourself.",
            });
          }}
        >
          Copy
        </Button>
      </Flex>
      <Field.Hint />
    </Field.Root>
  );
}

/** How to add the reference field: it changes the project's schema files, so the owner does it. */
function KeyFieldGuide({ collection, canEdit }: { collection: Collection; canEdit: boolean }) {
  const model = collection.uid.split(".").pop();
  return (
    <Box background="neutral100" hasRadius padding={4}>
      <Flex direction="column" alignItems="stretch" gap={3}>
        <Typography fontWeight="semiBold">Add the blogfastKey field</Typography>
        <Typography textColor="neutral600">
          BlogFast keeps a reference to each post in it, so a dropped connection never leaves a post
          twice.
        </Typography>
        {canEdit ? (
          <Flex gap={4} wrap="wrap">
            <Typography>
              Add another field, choose Text, name it blogfastKey, then save. Strapi restarts.
            </Typography>
            <LinkButton
              tag={NavLink}
              to={`/plugins/content-type-builder/content-types/${collection.uid}`}
              variant="secondary"
            >
              Open Content-Type Builder
            </LinkButton>
          </Flex>
        ) : (
          <>
            <Typography>
              Schemas are locked on this server. Add this line under attributes in src/api/{model}
              /content-types/{model}/schema.json, then deploy.
            </Typography>
            <CopyField label="Schema line" value={'"blogfastKey": { "type": "string" }'} />
          </>
        )}
      </Flex>
    </Box>
  );
}

function Confirm({
  title,
  body,
  trigger,
  onConfirm,
}: {
  title: string;
  body: string;
  trigger: ReactNode;
  onConfirm: () => Promise<void>;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger>{trigger}</Dialog.Trigger>
      <ConfirmDialog title={title} onConfirm={onConfirm}>
        {body}
      </ConfirmDialog>
    </Dialog.Root>
  );
}

export default function SettingsPage() {
  const { get, post, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState<"forbidden" | "error" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [accessKey, setAccessKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await get<Status>("/blogfast/status");
    setStatus(data);
  }, [get]);
  useEffect(() => {
    load().catch((error: { status?: number }) =>
      setFailed(error.status === 403 ? "forbidden" : "error"),
    );
  }, [load]);

  if (failed === "forbidden") return <Page.NoPermissions />;
  if (failed) return <Page.Error />;
  if (!status) return <Page.Loading />;

  const { collections, token, articles } = status;
  const uid =
    picked ??
    token?.uid ??
    (collections.find((c) => c.ready && c.keyField) ?? collections.find((c) => c.ready))?.uid ??
    collections[0]?.uid;
  const collection = collections.find((c) => c.uid === uid);
  const tokenFor = collections.find((c) => c.uid === token?.uid);
  const isPublic = status.address.startsWith("https://");

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      await load();
    } catch (error) {
      toggleNotification({ type: "danger", message: errorText(error) });
    } finally {
      setBusy(false);
    }
  };
  const create = () =>
    run(async () => {
      const { data } = await post<{ accessKey: string }>("/blogfast/token", { uid });
      setAccessKey(data.accessKey);
    });
  const disconnect = () =>
    run(async () => {
      await del("/blogfast/token");
      setAccessKey(null);
      toggleNotification({ type: "success", message: "Token revoked. BlogFast has no access." });
    });

  return (
    <Page.Main>
      <Page.Title>BlogFast</Page.Title>
      <Layouts.Header
        navigationAction={<Logo />}
        title="BlogFast"
        subtitle="Let BlogFast publish articles into this Strapi. You need a BlogFast account."
        primaryAction={
          <LinkButton href={INTEGRATIONS} isExternal variant="secondary" endIcon={<ExternalLink />}>
            Open BlogFast
          </LinkButton>
        }
      />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={6}>
          <Section title="Blog collection">
            {collection ? (
              <>
                <Field.Root name="collection">
                  <Field.Label>Where articles go</Field.Label>
                  <SingleSelect
                    value={uid}
                    onChange={(value) => {
                      setPicked(String(value));
                      setAccessKey(null);
                    }}
                  >
                    {collections.map((c) => (
                      <SingleSelectOption key={c.uid} value={c.uid}>
                        {c.name}
                      </SingleSelectOption>
                    ))}
                  </SingleSelect>
                </Field.Root>
                <Flex tag="ul" direction="column" alignItems="stretch" gap={3}>
                  {collection.checks.map((check) => (
                    <CheckRow key={check.label} check={check} />
                  ))}
                </Flex>
                {collection.needsKeyField && (
                  <KeyFieldGuide collection={collection} canEdit={status.canEditSchema} />
                )}
              </>
            ) : (
              <Typography>
                This project has no collection types yet. Create one for your blog in the
                Content-Type Builder.
              </Typography>
            )}
          </Section>

          <Section
            title="Access token"
            badge={
              token && (
                <StatusBadge variant={token.lastUsedAt ? "success" : "warning"} size="S">
                  <Typography fontWeight="bold">
                    {token.lastUsedAt
                      ? `Last used ${new Date(token.lastUsedAt).toLocaleString()}`
                      : "Not used yet"}
                  </Typography>
                </StatusBadge>
              )
            }
          >
            <Typography textColor="neutral600">
              The token can read, create and update entries in{" "}
              {token && tokenFor ? tokenFor.name : (collection?.name ?? "one collection")}, use the
              Media Library, and read your content types. It cannot delete anything or open other
              collections.
            </Typography>
            {accessKey && (
              <Box background="primary100" hasRadius padding={5}>
                <Flex direction="column" alignItems="stretch" gap={4}>
                  <Typography fontWeight="semiBold">
                    Copy both now. This page shows the token once.
                  </Typography>
                  <Grid.Root gap={4}>
                    <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                      <CopyField label="Strapi address" value={status.address} />
                    </Grid.Item>
                    <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
                      <CopyField label="API token" value={accessKey} />
                    </Grid.Item>
                  </Grid.Root>
                  {!isPublic && (
                    <Typography textColor="warning700">
                      BlogFast needs a public https address. Create the token on your live Strapi,
                      or set url in config/server if this is it.
                    </Typography>
                  )}
                  <Flex gap={4} wrap="wrap">
                    <LinkButton href={INTEGRATIONS} isExternal endIcon={<ExternalLink />}>
                      Paste them in BlogFast
                    </LinkButton>
                    <Typography textColor="neutral600">
                      Integrations, then Connect on the Strapi card.
                    </Typography>
                  </Flex>
                </Flex>
              </Box>
            )}
            <Flex gap={2} wrap="wrap">
              {token ? (
                <>
                  <Confirm
                    title="Replace the token?"
                    body={`The current token stops working at once. Paste the new one in BlogFast to keep publishing${collection ? ` to ${collection.name}` : ""}.`}
                    onConfirm={create}
                    trigger={
                      <Button variant="secondary" disabled={!collection?.ready || busy}>
                        Replace token
                      </Button>
                    }
                  />
                  <Confirm
                    title="Disconnect BlogFast?"
                    body="This revokes the token, so BlogFast can no longer publish here. Your articles stay."
                    onConfirm={disconnect}
                    trigger={
                      <Button variant="danger-light" disabled={busy}>
                        Disconnect
                      </Button>
                    }
                  />
                </>
              ) : (
                <Button onClick={create} loading={busy} disabled={!collection?.ready}>
                  Create token
                </Button>
              )}
            </Flex>
            <Typography variant="pi" textColor="neutral600">
              To let BlogFast unpublish articles too, add an{" "}
              <Link tag={NavLink} to="/settings/admin-tokens">
                admin token
              </Link>{" "}
              with Content Manager Read and Publish. Strapi's API tokens cannot unpublish.{" "}
              <Link href={DOCS} isExternal>
                Setup guide
              </Link>
            </Typography>
          </Section>

          {tokenFor && (
            <Section title="Latest articles from BlogFast">
              {articles.length ? (
                <Table colCount={3} rowCount={articles.length + 1}>
                  <Thead>
                    <Tr>
                      <Th>
                        <Typography variant="sigma">Title</Typography>
                      </Th>
                      <Th>
                        <Typography variant="sigma">Status</Typography>
                      </Th>
                      <Th>
                        <Typography variant="sigma">Updated</Typography>
                      </Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {articles.map((article) => (
                      <Tr key={article.id}>
                        <Td>
                          <Link
                            tag={NavLink}
                            to={`/content-manager/collection-types/${tokenFor.uid}/${article.id}`}
                          >
                            {article.title}
                          </Link>
                        </Td>
                        <Td>
                          <Flex>
                            {" "}
                            <StatusBadge variant={article.live ? "success" : "secondary"} size="S">
                              <Typography fontWeight="bold">
                                {article.live ? "Published" : "Draft"}
                              </Typography>
                            </StatusBadge>
                          </Flex>
                        </Td>
                        <Td>
                          <Typography>{new Date(article.updatedAt).toLocaleString()}</Typography>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              ) : (
                <Typography textColor="neutral600">
                  {tokenFor.keyField
                    ? "The articles BlogFast publishes show here."
                    : "This list needs the blogfastKey field."}
                </Typography>
              )}
            </Section>
          )}
        </Flex>
      </Layouts.Content>
    </Page.Main>
  );
}
