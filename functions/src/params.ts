/** Deployment parameters of the functions. Values come from `functions/.env.<projectId>` (see functions/.env.example). */
import { defineBoolean, defineString } from 'firebase-functions/params';

/**
 * Time zone of the organization, used for "due tomorrow", for the 08:00 reminder run and for the nightly demo reset.
 * TODO(phase 6): read it from the organization's instance settings instead of one deployment-wide value.
 */
export const ORGANIZATION_TIME_ZONE = defineString('ORGANIZATION_TIME_ZONE', {
  default: 'Europe/Istanbul',
  description: 'IANA time zone in which deadline reminders are computed and sent (08:00 local time)'
});

/** Public demo: protects the demo accounts, caps Storage and enables the nightly reset (`resetDemo`). */
export const DEMO_MODE = defineBoolean('DEMO_MODE', {
  default: false,
  description: 'Run as a public demo: protect demo accounts, cap uploads and reset the data every night'
});

/**
 * Browser origins that may call the HTTP functions (CORS), comma separated, e.g. https://spektif.example.com
 * (a string param on purpose: a list param needs JSON syntax in the .env file and fails on an empty value).
 */
export const ALLOWED_WEB_ORIGINS = defineString('ALLOWED_WEB_ORIGINS', {
  default: '',
  description: 'Origins of the web app that may call the HTTP functions (comma separated, no trailing slash)'
});
