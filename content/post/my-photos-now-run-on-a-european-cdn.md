---
title: My photos now run on a European CDN for $2 a month
subtitle: Cloud Native
abstract: >-
  Yesterday I concluded that moving my photo site off AWS to a European
  provider would cost 40 times as much. Today it runs on bunny.net, a CDN
  company from Slovenia — and it moved to
  photos.coderbyheart.de, so hosting, DNS, and domain are all European now.
date: 2026-12-28T21:00:00+01:00
---

![Technical blog header titled 'Bunny hops to the front' with subtitle 'European Cloud Alternatives: Price & Feature Comparison · Dec 2026 · Markus Tacker', styled in dark gray with hot pink highlights. On the left, a fading gray AWS cloud and an American flag with a €0.50/month tag and Lambda, S3, and GitHub Pages labels points via a pink arrow toward an orange bunny wearing a blue cape with the European flag and a card for photos.coderbyheart.de showing six Nordic landscape thumbnails and pink pills for Container, CDN, GitLab and Storage. A bottom bar pairs four Nordic landscape photos with a cost comparison from AWS €0.50/month to bunny.net $1.27–1.92/month.](../media/bunny-hops-to-the-front.jpeg)

[Yesterday I compared](/moving-my-photos-off-aws-would-cost-40-times-as-much)
three European providers for my photo page and the results were bleak: €20 a
month instead of €0.50, because none of them can run my image scaler without
paying for it while it is idle.

However, I missed two good options, Scaleway and Bunny. Scaleway was recommended by [Paul Kirchbichler](https://www.linkedin.com/in/paul-kirchbichler/) and would have been a good choice because the scaler could have kept its existing S3 code unchanged, so it could have stayed portable across providers. Pulumi in TypeScript would also have kept the infrastructure code closest to CDK. And it is the only one of the now five alternatives with documented scale-to-zero: Serverless Containers with a minimum scale of 0 drop to zero instances when nothing triggers them, and use no resources while idle, at a cost close to Bunny's of about €2.30 a month plus container time beyond the free tier. However Bunny was recommended by [Emrul Islam](https://www.linkedin.com/in/emrul-islam-7aa31b29a/) and looked like the easier option to implement and likely has a lower monthly total.

Bunny bills what's used, Scaleway bills what's allocated. On Bunny, CPU is billed per second of CPU time containers consume, and RAM by measured use in 64 MB blocks. Scaleway bills a container's full allocated vCPU and memory while it runs. Each Scaleway instance waits 15 minutes before scaling to zero, and that waiting time is billed too. In the worst case, a 1 vCPU / 2 GB container never scales down, Scaleway comes to about €36 a month. On Bunny, an idle container costs roughly $0.46 a month plus the CPU time the conversions actually use.

As of today the site is moved to a GitLab hosted source code repo, published to Bunny CDN with a .de Domain (registered at the German Key Systems) — and the monthly bill should end up at less than 2 EUR.

## bunny.net is a CDN that grew a platform

[bunny.net](https://bunny.net/) from Ljubljana, Slovenia, started as a content
delivery network and added the two things my photo page needs on top of it:
[storage zones](https://bunny.net/docs/storage) with an S3-compatible API and
[Magic Containers](https://bunny.net/magic-containers/), which run a Docker
image in their edge network.

That combination changes the cost math. The scaler does not scale to zero, and
I wrote I would accept that — if the always-on instance is small enough. A
container with 128 to 256 MiB of memory costs $0.47 to $0.93 a month. That is
the whole "waiting" cost. Everything else is pay-per-use: storage at $0.01 per
GB, traffic at $0.01 per GB in Europe.

The one thing I ruled out — [Bunny
Optimizer](https://bunny.net/docs/optimizer/pricing.md), their built-in image
resizing, at $9.50 per pull zone per month — would have removed all my scaling
code. But it costs five times what the whole page will cost.

## What replaced what

| Before                           | After                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| GitHub Pages                     | bunny.net storage zone behind a pull zone                                                              |
| GitHub Actions                   | GitLab CI/CD, also for the infrastructure                                                              |
| Lambda with ImageMagick          | One container on Magic Containers with ImageMagick                                                     |
| S3 bucket with originals         | bunny.net storage zone (S3-compatible, for the migration)                                              |
| S3 bucket with resized images    | The pull zone's [Perma-Cache](https://bunny.net/docs/cdn/perma-cache.md)                               |
| Lambda URL that redirected       | The scaler returns the image directly                                                                  |
| AWS CDK in TypeScript            | OpenTofu with bunny.net's [official provider](https://github.com/BunnyWay/terraform-provider-bunnynet) |
| Contentful resized 18,200 photos | The same bunny.net scaler does all photos now                                                          |
| `photos.coderbyheart.com`        | `photos.coderbyheart.de`                                                                               |

The website is a static build, synced to a storage zone. A deploy uploads only
the files that changed, comparing SHA-256 checksums, and deletes the ones that
are gone. Client-side routes like `/takenAt/2026` are answered with
`index.html` and status 200, which works better than the 404-copy trick GitHub
Pages needed.

## The domain is European now, too

The page used to be `photos.coderbyheart.com`, served by GitHub Pages from the
US. It is now
[photos.coderbyheart.de](https://photos.coderbyheart.de/), served by bunny.net
from Frankfurt (and replicated across their European edge), with a Let's
Encrypt certificate the CDN issues and renews on its own.

That makes the whole chain European: the `.de` domain is run by
[DENIC](https://www.denic.de/), its DNS records are at
[domaindiscount24](https://www.domaindiscount24.com/) (Key-Systems, Germany),
and the content comes from bunny.net (Slovenia). With 20,700 photos of my
family and my life, where the bytes are served from is part of why I moved.

## Moving 20,700 photos

The 2,136 recent photos were on S3, 14.6 GB. `rclone` copied them to the
storage zone over Bunny's S3-compatible API, and every file was then verified by
size and MD5 — 2,572 of 2,572 matched.

The older photos — about 18,200 — were (and partly still are) served by
Contentful, whose free plan includes 50 GB of downloads per billing period.
They move in two batches: about 40 GB now, the remaining 14 GB after the
allowance resets in January. Until then those photos keep their embedded
previews for now. Only photos that were verified by checksum are switched to the
new URLs in the Markdown files, so a failed copy never breaks the site.

The photos themselves live where they always did: as Markdown files in
[git](https://gitlab.com/coderbyheart/photos), with metadata and two tiny
preview images. Only those Markdown files are committed; the originals never go
through GitLab, they live in the storage zone alone.

## What it costs

Expected monthly cost, at bunny.net's prices:

|                                  | $ per month |
| -------------------------------- | :---------- |
| Scaler memory, 128–256 MiB       | 0.47–0.93   |
| Scaler CPU, ~1,000 resizes       | <0.01       |
| Storage for 68.5 GB of originals | 0.69        |
| Storage for resized images       | 0.02–0.21   |
| CDN traffic, ~10 GB              | 0.10        |
| Total                            | 1.27–1.92   |

Compared to the €0.50 I paid on AWS, that is about three times as much, not
forty. The [previous post](/moving-my-photos-off-aws-would-cost-40-times-as-much)
ended with two things I could do to prepare: make the scaler provider-neutral
and give it a domain of my own. Both happened — `lambda.ts` became [a plain
HTTP server in a container](https://gitlab.com/coderbyheart/photos-scaler), and
all photos are served from `images.photos.coderbyheart.de`.

## What I lost

The scaler no longer scales to zero, which is the one thing I genuinely liked
about serverless. One small instance now runs all the time, and it costs about
half the bill. The infrastructure is defined in OpenTofu instead of TypeScript,
which I will miss, and bunny.net has no equivalent to the AWS role GitHub
assumed via OpenID Connect — the CI jobs hold an API key instead. This is a
serious downside of the new setup. I'd love for more platforms to enable
trust-based access control instead of having to copy & paste API keys around
like a caveman.

## Final conclusion ... in the draft folder

The old setup stays untouched until February: the Lambda keeps serving the
`.com` domain, S3 keeps the originals, Contentful serves the older photos. This
allows me to do a bit more testing on the performance and reliability of the new
pipeline.
