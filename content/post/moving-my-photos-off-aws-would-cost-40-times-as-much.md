---
title: Moving my photos off AWS would cost 40 times as much
subtitle: Cloud Native
abstract: >-
  I've wanted to move photos.coderbyheart.com to a European hosting alternative,
  so I compared UpCloud, Orkestr, and OVHcloud. The results are bleak: only one
  of them can host the whole project today, and my bill would go from €0.50 to
  about €20 a month, mainly because none of them can run my image scaler without
  charging for it while it is idle.
date: 2026-12-27T13:00:00+01:00
---

![Blog header for "Migrating my photo website off AWS: UpCloud vs Orkestr vs OVHcloud" by Markus Tacker (Dec 2026), styled in dark gray with pink highlights. On the left, AWS today costs €0.50/month (pay-per-use Lambda and S3 with scale-to-zero). Arrows point to three European cloud cards: UpCloud (Finland, €8.30–€20.40/month, marked as the only complete provider today with S3 buckets, CDN, and a 1–2 GB cloud server, but no scale-to-zero), OVHcloud (France, €9.30–€15.00/month, mature S3 storage and alpha Functions, needs a load balancer for HTTPS), and Orkestr (EU beta, €15/month, push-to-deploy and scale-to-zero, no object storage for photos). A bottom summary bar pairs a small collage of Nordic landscape photos with a yearly cost comparison: AWS at €6/year versus European alternatives at €100–€245/year.](../media/moving-photos-to-european-alternatives.jpg)

I've wanted to move my photo page,
[photos.coderbyheart.com](https://photos.coderbyheart.com/), to a European
hosting alternative. For my
[small software factory](/software-factory-experiment-with-opengeni-and-melious)
I already use a provider that hosts its models in the EU, so how hard can it be
to host a few photos?

I compared three providers: [UpCloud](https://upcloud.com/) from Finland,
[Orkestr](https://orkestr.eu/), which runs on Hetzner and OVH data centers in
the EU, and [OVHcloud](https://www.ovhcloud.com/) from France. The results are
bleak. Only UpCloud can host everything on its own today, and it would cost 40
times what I pay now.

## What I pay €0.50 a month for

The project is small. The website is a static [Vite](https://vite.dev/) build
on [GitHub Pages](https://pages.github.com/). On AWS there are two S3 buckets
and one Lambda function, the
[photos-scaler](https://github.com/coderbyheart/photos-scaler). When a browser
asks for an image in a certain size, the function looks for it in the bucket
with the resized images. If it isn't there, it converts the original to WebP
with [ImageMagick](https://imagemagick.org/) and stores the result. Then it
redirects to the file.

Every variant is computed exactly once, and in between the function costs
_nothing_. This is what I like about serverless, and why I have been
[building this way for over ten years](/serverless-on-aws).

There is one more dependency: about 18,200 of my photos are still resized by
[Contentful](https://www.contentful.com/), on their free tier. I want all of it
to end up at _one_ European provider: the website, the buckets, the scaler, and
the Contentful photos. I prefer a scaler that scales to zero, but I would
accept one that is always on.

## UpCloud has everything, except functions

UpCloud comes closest. It has
[static websites](https://upcloud.com/docs/guides/host-static-website-object-storage/)
with a mode for single-page apps and automatic certificates, S3-compatible
storage at €5 a month for 250 GB including traffic, and a CDN in open beta. It
also has a [Pulumi](https://www.pulumi.com/registry/packages/upcloud/) provider,
so I could keep defining my infrastructure in TypeScript.

What it doesn't have is functions, and they are not on the
[public roadmap](https://upcloud.com/docs/roadmap/) either. The scaler would
become a container on a server that runs around the clock, waiting for somebody
to look at a photo in a size that nobody has asked for before.

![Architecture diagram titled "On UpCloud, a small always-on server replaces the Lambda". A browser loads the static website from a bucket in SPA mode, and requests images through the UpCloud CDN, which is in open beta and caches the 301 redirects and the WebP files. On a cache miss, the CDN asks the scaler, a container with Node.js and ImageMagick on an always-on Cloud Server, from €8.30 a month. The scaler reads from the originals bucket and writes WebP files to the resized bucket. GitHub Actions deploys everything on push to saga. All parts except the browser and GitHub Actions run at UpCloud.](../media/photos-on-upcloud.png)

How small can that server be? On Lambda, the function peaked at about 716 MiB of
memory, so 1 GB sounds like enough. It isn't. In a local test with my six
largest originals, a 48 megapixel portrait hit the limit at 1,023 MiB and the
conversion got killed. ImageMagick has a hint that makes it load a smaller
version of a JPEG in the first place:

```bash
convert -define jpeg:size=3000x0 original.jpg -resize 3000x resized.webp
```

With it, all 24 test conversions passed, and the worst one needed 465 MiB. The
savings shrink when the requested size gets close to the size of the original,
so I would still pick the server with 2 GB.

## Orkestr has functions, but nowhere to put the photos

Orkestr has the developer experience I want: it deploys on push, creates
preview environments for pull requests, and its
[functions](https://orkestr.eu/docs/features/functions) scale to zero. I set up
all my projects around
[push-to-deploy](/push-to-deploy-as-the-means-to-deal-with-uncertainty), so
this is the closest to how I want to work.

But it has no object storage for apps, and that rules it out for a photo page.
There is also no Terraform or Pulumi provider, and the whole platform is still
in beta.

It isn't cheap for a small project either. There is a free plan, but its
functions only get 256 MB of memory, and my scaler needs up to 465 MiB, even
with the JPEG hint. So I would need the Pro plan with 512 MB, which costs
[€15 per seat a month](https://orkestr.eu/pricing). The function scales to zero,
but the bill doesn't. The documentation also doesn't say whether functions can
run ImageMagick, so I might end up with a container there, too.

## OVHcloud has both, but not yet

OVHcloud has mature S3-compatible storage, and it is working on
[Functions](https://docs.ovhcloud.com/en/guides/public-cloud/serverless/deploy-first-function.md)
that would keep my scaler at zero. Right now they are a closed alpha in Paris,
without an SLA, and marked as not for production.

Then there is HTTPS. Websites in a bucket are
[served over plain HTTP](https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-website.md).
The documented way to get a certificate is to
[put a load balancer in front](https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-website-https.md).
Together with its IP address, that is €8.03 a month, more than six times what
storing all my photos there would cost.

## What it would cost

These are list prices before VAT, for about 90 GiB of photos and little traffic:

```text
                                      € per month   vs. today
AWS today                                    0.50
UpCloud, 2 GB server                        20.40         40×
UpCloud, 1 GB server                        13.30         27×
OVHcloud, always-on instance                15.00         30×
OVHcloud, Functions (once released)          9.30         19×
Orkestr Pro, without photo storage          15.00         30×
```

The UpCloud CDN adds €0.87 per 100 GB, and OVHcloud has not published a price
for Functions, so that line is without usage. With Orkestr, I would have to pay
a second provider for storing the photos on top.

To be fair, €20 a month is not a fortune. But it is about €245 a year instead of
€6, for a page that does exactly the same as before.

There is one more thing I would lose. Today,
[GitHub Actions logs in to AWS without a stored secret](https://docs.github.com/en/actions/concepts/security/openid-connect).
None of the three documents an equivalent, so I would be back to keeping API
tokens in GitHub.

## What about AWS in Europe?

The [AWS European Sovereign Cloud](https://www.aws.eu/) could run almost my
whole stack and still scale to zero. It doesn't have
[Lambda function URLs](https://docs.aws.eu/esc/latest/userguide/lambda.html), so
I would have to put an API Gateway in front of the scaler. It is run by German
companies and has its own accounts and billing. But it still belongs to Amazon,
a US company, so it is not the European alternative I was looking for.

## What I can do now

Two things make a later move easier, and I can do both while staying on AWS:

1. _Make the scaler provider-neutral_: read the storage endpoint from the
   configuration instead of building AWS host names in the code, and package it
   as a container that runs anywhere.
1. _Give the scaler a domain that I own_: 2,136 of my photos have the URL of the
   Lambda function in their metadata. With my own domain, the next move is a DNS
   change instead of a rewrite.

## Why it is so much more expensive

It's mainly the image scaler. None of the three providers has an alternative to
Lambda that I can use for it today _and_ that costs nothing while it is idle.
OVHcloud Functions are not released yet, and Orkestr charges a flat fee even if
its functions sleep.

What is left is a container that runs around the clock, and that drives up the
costs. On UpCloud, the server for it is €15.40 of the €20.40, three quarters of
the bill. On OVHcloud, the instance is €5.71, and the load balancer for HTTPS
adds another €8.03. Storing the photos is not the problem: that costs €1 to €5 a
month.

There might be a cheaper solution if I combined multiple providers. But my goal
was to keep everything within _one_ provider, and not to make the deployment
more complex than it is today.

My scaler has to do its work once per photo and size. On AWS, I pay for exactly
that. At the European providers I looked at, I would pay for the waiting.

## References

- [Migrating the photos project off AWS: UpCloud vs Orkestr vs OVHcloud](https://gist.github.com/coderbyheart/7acbbbaa169536c4226f0a6086953e01)
  — the original research behind this post
