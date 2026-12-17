import { GoogleGenAI } from '@google/genai';
import type {
  BriefingResult,
  CommunityReport,
  MlStatusResponse,
  NearestStationResult,
  PakistanDistrict,
  SatelliteObservation,
  WeatherSnapshot,
} from '../src/types/sovereign.ts';

export async function generateDisasterBriefing(context: {
  district: PakistanDistrict;
  weather: WeatherSnapshot | null;
  satelliteObservations: SatelliteObservation[];
  nearestStations: NearestStationResult[];
  reports: CommunityReport[];
  mlStatus: MlStatusResponse;
}): Promise<BriefingResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to generate AI disaster briefings.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const groundedPayload = {
    district: context.district,
    weather: context.weather,
    nearbySatelliteObservations: context.satelliteObservations.slice(0, 12),
    nearestPoliceStations: context.nearestStations.map((s) => ({
      name: s.station.name,
      district: s.station.district,
      straightLineKm: s.straightLineKm,
      contactNumber: s.station.contactNumber,
      emailAddress: s.station.emailAddress,
      source: s.station.source,
    })),
    communityReportsInDistrict: context.reports
      .filter((r) => r.district.toLowerCase() === context.district.name.toLowerCase())
      .slice(0, 10),
    mlPipelineStatus: {
      modelsTrained: context.mlStatus.models.some((m) => m.status === 'trained'),
      details: context.mlStatus.models.map((m) => ({
        name: m.name,
        status: m.status,
        reason: m.reason,
      })),
    },
  };

  const systemInstruction = `You are the Sovereign-Shield Climate Threat & Emergency Intelligence Analyst for Pakistan.
Write a clear, factual, plain-language disaster preparedness briefing using ONLY the verified JSON context provided.
CRITICAL GROUNDING RULES:
1. NEVER invent weather values, river discharge values, satellite hotspots, police station staffing/vehicles/response times, or ML accuracy scores.
2. If ML models show status "not_trained", explicitly state that ML flood/wildfire models are awaiting labeled training datasets and rely strictly on observed meteorological indicators.
3. If no nearby satellite observations or community reports exist, state "None observed in current feed" rather than fabricating incidents.
4. Label all distances to police stations as straight-line geographic distances unless road distance is explicitly present.
5. Structure the report with these exact Markdown headings:
   ## 1. Location Overview
   ## 2. Current Weather & Hydrological Conditions
   ## 3. Available Satellite & Threat Observations
   ## 4. Machine Learning Risk Status
   ## 5. Nearby Emergency Infrastructure (Police Stations)
   ## 6. Recommended Preparedness Actions
   ## 7. Data Sources & Timestamps`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: `Generate a structured Sovereign-Shield disaster intelligence briefing for ${context.district.name}, ${context.district.province} based strictly on this real-time telemetry JSON:\n\n${JSON.stringify(groundedPayload, null, 2)}`,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const reportMarkdown = interaction.output_text?.trim();
  if (!reportMarkdown) {
    throw new Error('Gemini returned an empty response for the disaster briefing.');
  }

  const sourcesUsed = [
    context.weather ? context.weather.source : null,
    context.weather?.riverDischarge.available ? context.weather.riverDischarge.source : null,
    'NASA EONET / NASA FIRMS Feed',
    context.nearestStations.length > 0 ? 'OpenStreetMap / Uploaded Police Dataset' : null,
  ].filter((x): x is string => Boolean(x));

  return {
    districtName: context.district.name,
    generatedAt: new Date().toISOString(),
    model: 'gemini-4-hydrogen',
    reportMarkdown,
    sourcesUsed,
  };
}
