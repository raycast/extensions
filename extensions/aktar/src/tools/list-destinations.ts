import { listDestinations } from "../api/client";
import { canBrowse, canDeleteAfter, canMakeTemporaryLinks, kindName } from "../lib/kinds";

/**
 * List the storage destinations configured in Aktar. Each destination is one
 * S3-compatible bucket (kind "s3"), WebDAV or Nextcloud folder ("webdav"),
 * SFTP, FTP/FTPS or SCP server folder ("sftp", "ftp", "scp"), GitHub
 * repository ("github"), Immich server ("immich"), pCloud folder ("pcloud"),
 * folder on this computer ("local"), or custom uploader ("http", Imgur too),
 * an HTTP server that names each file and returns its link; the default one
 * is used when the user doesn't name one. temporaryLinks, deleteAfter and
 * listFiles say what each one can do.
 */
export default async function tool() {
  const destinations = await listDestinations();
  return {
    destinations: destinations.map((destination) => ({
      id: destination.id,
      name: destination.name,
      kind: destination.kind,
      /** The kind for people: "S3", "Nextcloud", "FTPS", "Imgur"... */
      kindName: kindName(destination),
      provider: destination.providerName,
      bucket: destination.bucket,
      publicBaseURL: destination.publicBaseURL || null,
      isDefault: destination.isDefault,
      temporaryLinks: canMakeTemporaryLinks(destination),
      deleteAfter: canDeleteAfter(destination),
      listFiles: canBrowse(destination),
    })),
  };
}
