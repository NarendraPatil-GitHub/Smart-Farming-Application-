import { HttpException, HttpStatus } from '@nestjs/common';

export type SupportedFarmerLocale = 'en' | 'hi' | 'mr';

export interface MultilingualMessage {
  readonly en: string;
  readonly hi: string;
  readonly mr: string;
}

export interface FarmerFriendlyFeedback {
  readonly code: string;
  readonly message: string;
  readonly localized: MultilingualMessage;
  readonly nextStepHint: string;
}

/**
 * WU-P0-31 Mandatory Farmer-First UX Principles & Plain-Language Message Catalog
 * Ensures:
 * - Zero technical jargon (no "UUID", "tenant", "persistence", "CRS", or "PostGIS" in farmer-facing messages)
 * - Trilingual support (`en`, `hi`, `mr`) out of the box
 * - Clear, actionable guidance for every feedback banner and validation error
 */
export const FARMER_FEEDBACK_CATALOG: Readonly<
  Record<
    string,
    {
      readonly message: MultilingualMessage;
      readonly nextStepHint: MultilingualMessage;
    }
  >
> = {
  FARM_CREATED_SUCCESS: {
    message: {
      en: 'Farm created successfully.',
      hi: 'खेत सफलतापूर्वक जुड़ गया है।',
      mr: 'शेत यशस्वीरित्या तयार झाले आहे.',
    },
    nextStepHint: {
      en: 'You can now add your land parcel (7/12 survey record) to this farm.',
      hi: 'अब आप इस खेत में अपनी ज़मीन का सर्वे नंबर जोड़ सकते हैं।',
      mr: 'आता आपण या शेतात आपला ७/१२ गट क्रमांक जोडू शकता.',
    },
  },
  FARM_UPDATED_SUCCESS: {
    message: {
      en: 'Farm details saved.',
      hi: 'खेत की जानकारी सुरक्षित कर ली गई है।',
      mr: 'शेताची माहिती जतन केली आहे.',
    },
    nextStepHint: {
      en: 'Your updated farm details are active.',
      hi: 'आपकी बदली हुई जानकारी लागू हो गई है।',
      mr: 'आपली अद्ययावत माहिती लागू झाली आहे.',
    },
  },
  PARCEL_SAVED_DRAFT: {
    message: {
      en: 'Land parcel saved as draft.',
      hi: 'ज़मीन का विवरण ड्राफ्ट के रूप में सुरक्षित किया गया।',
      mr: 'जमिनीचा गट मसुदा (ड्राफ्ट) म्हणून जतन केला आहे.',
    },
    nextStepHint: {
      en: 'Confirm the boundary or attach your 7/12 document when ready.',
      hi: 'तैयार होने पर सीमा की पुष्टि करें या अपना दस्तावेज़ जोड़ें।',
      mr: 'तयार असल्यावर हद्द निश्चित करा किंवा ७/१२ कागदपत्र जोडा.',
    },
  },
  PARCEL_SAVED_PROVISIONAL: {
    message: {
      en: 'Land parcel saved for daily farming use (pending verification).',
      hi: 'दैनिक खेती के उपयोग के लिए ज़मीन सुरक्षित की गई (सत्यापन बाकी है)।',
      mr: 'दैनंदिन शेती कामासाठी गट जतन केला आहे (पडताळणी बाकी आहे).',
    },
    nextStepHint: {
      en: 'You can create crop plots right away. Marketplace selling and organic certification unlock once documents are verified.',
      hi: 'आप अभी फसल प्लॉट बना सकते हैं। दस्तावेज़ सत्यापन के बाद बाज़ार बिक्री और जैविक प्रमाणन खुल जाएंगे।',
      mr: 'आपण आताच पीक प्लॉट तयार करू शकता. कागदपत्र पडताळणीनंतर बाजार विक्री आणि सेंद्रिय प्रमाणन सुरू होईल.',
    },
  },
  PARCEL_VERIFIED_SUCCESS: {
    message: {
      en: 'Land parcel verified for full farm operations.',
      hi: 'ज़मीन का विवरण सभी कार्यों के लिए सत्यापित हो गया है।',
      mr: 'जमिनीचा गट सर्व शेती कामांसाठी पडताळला गेला आहे.',
    },
    nextStepHint: {
      en: 'This parcel is now eligible for crop plots, produce lots, and certification preparation.',
      hi: 'यह ज़मीन अब फसल प्लॉट, उपज बिक्री और प्रमाणन तैयारी के लिए तैयार है।',
      mr: 'हा गट आता पीक प्लॉट, शेतमाल विक्री आणि प्रमाणन तयारीसाठी पात्र आहे.',
    },
  },
  PARCEL_DISPUTED_RESTRICTED: {
    message: {
      en: 'This land parcel is marked under review due to an ownership or boundary dispute.',
      hi: 'स्वामित्व या सीमा विवाद के कारण यह ज़मीन समीक्षा में है।',
      mr: 'मालकी किंवा हद्दीच्या वादामुळे हा गट तपासणीखाली आहे.',
    },
    nextStepHint: {
      en: 'New plots and commercial sales are paused until the dispute is resolved.',
      hi: 'विवाद सुलझने तक नए प्लॉट और बिक्री रुकी हुई हैं।',
      mr: 'वाद मिटेपर्यंत नवीन प्लॉट आणि विक्री थांबवण्यात आली आहे.',
    },
  },
  PLOT_SAVED_SUCCESS: {
    message: {
      en: 'Cultivation plot saved.',
      hi: 'खेती का प्लॉट सुरक्षित हो गया है।',
      mr: 'लागवडीचा प्लॉट जतन झाला आहे.',
    },
    nextStepHint: {
      en: 'You can now plan your seasonal crop on this plot.',
      hi: 'अब आप इस प्लॉट पर अपनी मौसमी फसल शुरू कर सकते हैं।',
      mr: 'आता आपण या प्लॉटवर हंगामी पिकाची नोंद करू शकता.',
    },
  },
};

export function buildFarmerFeedback(
  code: keyof typeof FARMER_FEEDBACK_CATALOG,
  locale: SupportedFarmerLocale = 'en'
): FarmerFriendlyFeedback {
  const entry = FARMER_FEEDBACK_CATALOG[code];
  return {
    code,
    message: entry.message[locale] ?? entry.message.en,
    localized: entry.message,
    nextStepHint: entry.nextStepHint[locale] ?? entry.nextStepHint.en,
  };
}

/**
 * Throws an HTTP exception formatted for RFC 9457 Problem Details with
 * plain, understandable farmer-facing guidance (`detail`) rather than cryptic system jargon.
 */
export function throwFarmerDomainError(params: {
  status: HttpStatus;
  errorCode: string;
  title: string;
  farmerFriendlyDetail: string;
}): never {
  throw new HttpException(
    {
      title: params.title,
      detail: params.farmerFriendlyDetail,
      errorCode: params.errorCode,
    },
    params.status
  );
}
