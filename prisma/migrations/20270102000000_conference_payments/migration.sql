-- An Administration expense can pay Conference for a month, as it can District
ALTER TABLE "Request" ADD COLUMN "conferenceFor" TIMESTAMP(3);
